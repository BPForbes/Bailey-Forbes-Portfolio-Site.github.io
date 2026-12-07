/**
 * The pre-redesign page shell and styles, shared by the templates that have not moved
 * to `parts.mjs` yet. Each template that adopts the parts stops importing from here;
 * delete this file when the last one does.
 */

export const style = {
  body: 'margin:0;padding:24px 12px;background:#f4f5f7;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1f2328',
  card: 'max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px 28px 20px',
  heading: 'margin:0 0 12px;font-size:20px;line-height:1.3',
  text: 'margin:0 0 14px;font-size:16px;line-height:1.6',
  button: 'display:inline-block;padding:12px 20px;border-radius:8px;background:#1f2328;color:#ffffff;text-decoration:none;font-weight:600',
  foot: 'margin:20px 0 0;padding-top:14px;border-top:1px solid #d8dee4;font-size:13px;line-height:1.5;color:#59636e',
  link: 'color:#0969da',
};

export const shell = (heading, inner, foot) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="${style.body}"><div style="${style.card}">
<h1 style="${style.heading}">${heading}</h1>
${inner}
<p style="${style.foot}">${foot}</p>
</div></body></html>`;

export const SITE = '<a style="' + style.link + '" href="https://bailey-forbes.com/home/">bailey-forbes.com</a>';
