import { KAIRALI_NEW_LAUNCH_EMAIL_HTML } from './templates/kairali-new-launch-email';

export interface EmailTemplateItem {
  id: string;
  name: string;
  category: string;
  subject: string;
  description: string;
  htmlContent: string;
  version: number;
  source: 'built-in' | 'uploaded';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  fileName: string;
}

export const EMAIL_TEMPLATE_CATEGORIES = [
  'Product Launch',
  'B2B / Trade',
  'Newsletter',
  'Promotional',
  'Transactional',
  'Custom',
] as const;

export const BUILT_IN_EMAIL_TEMPLATES: EmailTemplateItem[] = [
  {
    id: 'builtin-kairali-new-launch-2026',
    name: 'Kairali 4 New Ayurvedic Products Launch',
    category: 'Product Launch',
    subject: 'Introducing Four New Products from the House of Kairali',
    description:
      'Premium 680px inline-CSS launch mailer for Veda Fresh, Vaa Oil, Triphala Tablets & Kizhi Potli with Kairtis Oil. Features official Kairali logo, authentic kairaliproducts.in taglines, verified India and international product links, stock disclosure, separate live web trade enquiry, and Mailercloud-managed unsubscribe footer. Ready for vendor-panel test; customer release remains subject to review.',
    htmlContent: KAIRALI_NEW_LAUNCH_EMAIL_HTML,
    version: 9,
    source: 'built-in',
    createdBy: 'Kairali Marketing',
    createdAt: '2026-12-10T14:55:00.000Z',
    updatedAt: '2026-12-14T07:33:01Z',
    fileName: 'kairali-new-launch-email.html',
  },
];

/** Includes older uploaded copies so they cannot accidentally use CRM SMTP. */
export function isVendorManagedEmailTemplate(template: { id?: string; htmlContent?: string }): boolean {
  return template.id === 'builtin-kairali-new-launch-2026' ||
    /<title>New Launch Collection|name=["']kairali-delivery["']\s+content=["']vendor["']/i.test(template.htmlContent || '');
}
