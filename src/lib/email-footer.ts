/**
 * The foot of our emails, which start straight with "Hi …": the round
 * orange icon (an image that reads on a light or a dark background), then
 * the name and the address as text, which mail apps recolour in dark mode.
 * (The wordmark image is dark ink only: it disappears in dark mode.)
 */
export const EMAIL_ICON = "https://commonshub.brussels/images/email/commonshub-icon.png"

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

export const emailFooter = (address: string, href = "https://commonshub.brussels") =>
  `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding:0 12px 0 0;vertical-align:middle"><a href="${href}"><img src="${EMAIL_ICON}" alt="" width="36" height="36" style="display:block;width:36px;height:36px;border:0"></a></td><td style="vertical-align:middle;font-size:13px;line-height:1.45;color:#5d625e"><a href="${href}" style="color:#001309;font-weight:700;text-decoration:none">Commons Hub Brussels</a><br>${esc(address)} · <a href="${href}" style="color:#5d625e">commonshub.brussels</a></td></tr></table>`
