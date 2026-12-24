export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [],
    v = "",
    quote = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quote && text[i + 1] === '"') {
        v += '"';
        i++;
      } else quote = !quote;
    } else if (ch === "," && !quote) {
      row.push(v);
      v = "";
    } else if ((ch === "\n" || ch === "\r") && !quote) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(v);
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
      v = "";
    } else v += ch;
  }
  if (v || row.length) {
    row.push(v);
    rows.push(row);
  }
  if (quote) throw Error("Unclosed quote in CSV");
  return rows;
}
