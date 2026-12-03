export function courseSignInEmail(confirmation: URL) {
  const subject = "Your MIT 6.S190 sign-in link";
  const htmlUrl = confirmation.href.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  const text = [
    "Confirm your sign-in to open the Engineering the Senses workspace.",
    `Continue to MIT 6.S190: ${confirmation.href}`,
    "This link works once and expires in 15 minutes.",
    "If you didn’t request this link, you can ignore this email.",
  ].join("\n\n");
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${subject}</title>
<style>
@media (prefers-color-scheme: dark) {
  .canvas {background-color:#202824 !important}
  .paper {background-color:#29332e !important;border-color:#49584f !important}
  .ink {color:#faf5e9 !important}
  .body-copy {color:#e0e5da !important}
  .quiet {color:#bdcbbf !important}
  .rule {border-color:#49584f !important}
  .button {background-color:#d6e9d7 !important;color:#203d32 !important}
}
@media (max-width:480px) {
  .outer {padding:16px 10px !important}
  .pad {padding-left:21px !important;padding-right:21px !important}
  h1 {font-size:29px !important}
}
</style>
</head>
<body class="canvas" style="margin:0;background-color:#f4f1e9;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">Confirm your sign-in to Engineering the Senses. Your link expires in 15 minutes.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="canvas" style="background-color:#f4f1e9">
<tr><td align="center" class="outer" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="paper" style="max-width:520px;background-color:#fffdf7;border:1px solid #dcded1;border-radius:12px;">
<tr><td class="pad" style="padding:24px 32px 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="rule" style="border-bottom:1px solid #dddfd3"><tr>
<td style="padding-bottom:18px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td width="43" style="vertical-align:middle"><img src="https://lattelab.org/apple-touch-icon.png" alt="" width="38" height="38" style="display:block;border:0;border-radius:50%"></td>
<td class="ink" style="color:#382a22;font:bold 25px/30px Georgia,'Times New Roman',serif;letter-spacing:-1.3px">latte lab.</td>
</tr></table></td>
<td align="right" class="quiet" style="padding-bottom:18px;color:#51675a;font:13px/18px 'Courier New',monospace;letter-spacing:.6px">MIT 6.S190</td>
</tr></table>
</td></tr>
<tr><td class="pad" style="padding:26px 32px 24px">
<h1 class="ink" style="margin:0 0 12px;color:#292e26;font:bold 32px/1.16 Arial,Helvetica,sans-serif;letter-spacing:-1.25px">Your course sign-in link</h1>
<p class="body-copy" style="margin:0 0 22px;color:#414c43;font:16px/1.5 Arial,Helvetica,sans-serif">Confirm your sign-in to open the <strong>Engineering the Senses</strong> workspace.</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td class="button" bgcolor="#355749" style="border-radius:6px;mso-padding-alt:14px 22px">
<a class="button" href="${htmlUrl}" style="display:inline-block;background-color:#355749;color:#ffffff;border-radius:6px;padding:14px 22px;font:bold 16px/20px Arial,Helvetica,sans-serif;text-decoration:none">Continue to MIT 6.S190</a>
</td></tr></table>
<p class="quiet" style="margin:14px 0 0;color:#58655b;font:14px/1.5 Arial,Helvetica,sans-serif">This link works once and expires in 15 minutes.</p>
</td></tr>
<tr><td class="pad" style="padding:0 32px 20px">
<p class="rule quiet" style="border-top:1px solid #dddfd3;padding-top:15px;margin:0;color:#58655b;font:13px/1.5 Arial,Helvetica,sans-serif">If you didn’t request this link, you can ignore this email.</p>
</td></tr>
</table></td></tr></table>
</body></html>`;
  return { subject, html, text };
}
