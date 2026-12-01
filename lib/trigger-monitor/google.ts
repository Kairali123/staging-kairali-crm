import { OAuth2Client } from 'google-auth-library'
import { decrypt, encrypt, appOrigin } from './security'
import { projectKey } from './model'
import { readMonitor, monitorTransaction } from './store'
import { ingestProcesses, type GoogleProcess } from './fns'
export const scopes = ['openid','email','https://www.googleapis.com/auth/drive.metadata.readonly','https://www.googleapis.com/auth/script.processes','https://www.googleapis.com/auth/script.projects.readonly']
export function oauthClient() {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) throw Error('Google OAuth is not configured')
  return new OAuth2Client(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, appOrigin()+'/api/trigger-monitor/callback')
}
export async function scanAccount(email: string) {
  const account=(await readMonitor()).accounts.find(a=>a.email===email)
  if(!account?.refreshToken) throw Error('Connect this Google account first')
  try {
    const auth=oauthClient();auth.setCredentials({refresh_token:decrypt(account.refreshToken)})
    const params=new URLSearchParams({q:"trashed = false and mimeType = 'application/vnd.google-apps.script'",pageSize:'100',fields:'nextPageToken,files(id,name)',spaces:'drive'})
    if(account.scanCursor)params.set('pageToken',account.scanCursor)
    const response=await auth.request<{nextPageToken?:string;files?:{id?:string;name?:string}[]}>({url:'https://www.googleapis.com/drive/v3/files?'+params,timeout:20000})
    await monitorTransaction(s=>{
      const a=s.accounts.find(x=>x.email===email)!; a.lastScan=new Date().toISOString();a.scanError=undefined;a.scanCursor=response.data.nextPageToken || undefined
      for(const f of response.data.files||[]) {
        if(!f.id) continue
        const key=projectKey(email,f.id), existing=s.projects.find(p=>p.key===key)
        if(existing) existing.name=f.name||existing.name
        else if(s.projects.length<1000) s.projects.push({key,email,scriptId:f.id,name:f.name||'Apps Script project',discoveredAt:a.lastScan})
        else a.scanError='Project limit reached (1000); discovery is incomplete.'
      }
    })
    return { discovered:response.data.files?.length||0, more:Boolean(response.data.nextPageToken) }
  } catch {
    await monitorTransaction(s=>{const a=s.accounts.find(x=>x.email===email);if(a)a.scanError='Google discovery failed. Reconnect the account and verify Drive API access.'})
    throw Error('Google discovery failed. Reconnect and verify Drive API access.')
  }
}
export async function completeGoogleConnection(code: string, expectedEmail: string, codeVerifier: string) {
  const auth=oauthClient(), {tokens}=await auth.getToken({code,codeVerifier})
  if(!tokens.id_token) throw Error('Google identity was not returned')
  const ticket=await auth.verifyIdToken({idToken:tokens.id_token,audience:process.env.GOOGLE_CLIENT_ID}),identity=ticket.getPayload()
  if(!identity?.email_verified || identity.email?.toLowerCase()!==expectedEmail) throw Error('Sign in with the selected Google account')
  const granted=tokens.scope?.split(' ')||[]
  if(!scopes.slice(2).every(x=>granted.includes(x))) throw Error('Drive metadata and Apps Script permissions are required')
  await monitorTransaction(s=>{
    const a=s.accounts.find(a=>a.email===expectedEmail)
    if(!a) throw Error('Account registration no longer exists')
    if(tokens.refresh_token) a.refreshToken=encrypt(tokens.refresh_token)
    if(!a.refreshToken) throw Error('Offline access is required; reconnect and grant consent')
    a.connectedAt=new Date().toISOString();a.scanError=undefined;a.scanCursor=undefined
  })
}

async function authFor(email: string) {
  const account=(await readMonitor()).accounts.find(a=>a.email===email)
  if(!account?.refreshToken) throw Error('Connect this Google account first')
  const auth=oauthClient();auth.setCredentials({refresh_token:decrypt(account.refreshToken)})
  return {auth,account}
}
/** Plain-language reason for a failed Google call, never the raw response. */
function googleError(e: unknown) {
  const msg=String((e as {response?:{data?:{error?:{message?:string}}}})?.response?.data?.error?.message||(e as Error)?.message||'')
  if(/user has not enabled the apps script api/i.test(msg)) return 'Turn ON "Google Apps Script API" at script.google.com/home/usersettings for this account, then Sync again.'
  if(/has not been used in project|is disabled|SERVICE_DISABLED/i.test(msg)) return 'Apps Script API is not enabled in the CRM Google Cloud project.'
  if(/insufficient|scope|invalid_grant|unauthorized/i.test(msg)) return 'Permission missing or expired. Click Reconnect and allow all requested access.'
  return 'Google request failed. Try Sync again; reconnect if it keeps failing.'
}
/** Pulls this account's trigger runs (time-driven + installable) since the last sync.
 *  The 40-minute overlap re-reads runs that were still running (Apps Script caps runs at ~30 min).
 *  First sync reads back up to 24 hours, bounded by maxPages. */
export async function syncProcesses(email: string, maxPages = 20) {
  const startedAt=new Date()
  try {
    const {auth,account}=await authFor(email)
    const since=account.processSyncedAt?new Date(Date.parse(account.processSyncedAt)-40*60000):new Date(startedAt.getTime()-24*3600000)
    const processes: GoogleProcess[]=[]
    let pageToken: string|undefined, pages=0
    do {
      const params=new URLSearchParams({pageSize:'200','userProcessFilter.startTime':since.toISOString()})
      params.append('userProcessFilter.types','TIME_DRIVEN');params.append('userProcessFilter.types','TRIGGER')
      if(pageToken)params.set('pageToken',pageToken)
      const res=await auth.request<{processes?:GoogleProcess[];nextPageToken?:string}>({url:'https://script.googleapis.com/v1/processes?'+params,timeout:20000})
      processes.push(...(res.data.processes||[]));pageToken=res.data.nextPageToken||undefined;pages++
    } while(pageToken&&pages<maxPages)
    // ponytail: when the page cap is hit, the oldest runs in the window are skipped (only on a first or long-missed sync).
    await monitorTransaction(s=>{ingestProcesses(s,email,processes,startedAt.getTime());const a=s.accounts.find(x=>x.email===email);if(a){a.processSyncedAt=startedAt.toISOString();a.syncError=pageToken?`Read the latest ${processes.length} runs only; older runs in this window were skipped.`:undefined}})
    return {runs:processes.length,partial:Boolean(pageToken)}
  } catch(e) {
    const message=googleError(e)
    await monitorTransaction(s=>{const a=s.accounts.find(x=>x.email===email);if(a)a.syncError=message})
    throw Error(message)
  }
}
/** Learns a script's title, its sheet (parentId) and the functions it has run in the last 7 days,
 *  so the dashboard can show which project and sheet a trigger belongs to. */
export async function mapProject(email: string, scriptId: string) {
  const key=projectKey(email,scriptId)
  try {
    const {auth}=await authFor(email)
    const project=(await auth.request<{title?:string;parentId?:string}>({url:`https://script.googleapis.com/v1/projects/${encodeURIComponent(scriptId)}`,timeout:20000})).data
    const params=new URLSearchParams({pageSize:'200','userProcessFilter.scriptId':scriptId,'userProcessFilter.startTime':new Date(Date.now()-7*86400000).toISOString()})
    const runs=(await auth.request<{processes?:GoogleProcess[]}>({url:'https://script.googleapis.com/v1/processes?'+params,timeout:20000})).data.processes||[]
    let sheet: {name?:string;owners?:{emailAddress?:string}[]}|undefined
    if(project.parentId){try{sheet=(await auth.request<{name?:string;owners?:{emailAddress?:string}[]}>({url:`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(project.parentId)}?fields=name,owners(emailAddress)&supportsAllDrives=true`,timeout:20000})).data}catch{/* Sheet may not be visible to this account. */}}
    await monitorTransaction(s=>{
      const p=s.projects.find(x=>x.key===key);if(!p)return
      if(project.title)p.name=project.title
      p.functions=Array.from(new Set(runs.map(r=>r.functionName).filter((f):f is string=>Boolean(f))))
      if(project.parentId){p.sheetId=project.parentId;if(sheet?.name)p.sheetName=sheet.name;const owner=sheet?.owners?.[0]?.emailAddress;if(owner)p.sheetOwner=owner.toLowerCase()}
      p.mappedAt=new Date().toISOString();p.mapError=undefined
    })
  } catch(e) {
    const message=googleError(e)
    await monitorTransaction(s=>{const p=s.projects.find(x=>x.key===key);if(p){p.mapError=message;p.mappedAt=new Date().toISOString()}})
    throw Error(message)
  }
}
