/**
 * The top of our emails: the round orange icon (an image, which reads on a
 * light or a dark background) and the name as text, which the mail app
 * recolours in dark mode. The wordmark image is dark ink only: it
 * disappears in dark mode.
 */
export const EMAIL_ICON = "https://commonshub.brussels/images/email/commonshub-icon.png"

export const emailHeader = (href = "https://commonshub.brussels") =>
  `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding:0 10px 0 0;vertical-align:middle"><a href="${href}"><img src="${EMAIL_ICON}" alt="" width="40" height="40" style="display:block;width:40px;height:40px;border:0"></a></td><td style="vertical-align:middle;font-size:18px;font-weight:700;line-height:1.2"><a href="${href}" style="color:#001309;text-decoration:none">Commons Hub Brussels</a></td></tr></table>`
