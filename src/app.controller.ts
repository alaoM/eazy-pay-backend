import { Controller, Get, Query, Header } from '@nestjs/common';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  /**
   * Smart QR Deep-Link Landing Page:
   * - Scans from ANY built-in phone camera / external QR scanner open this URL.
   * - Attempts to launch EazyPay automatically (Expo Go via exp:// in dev, or eazypay:// in standalone builds).
   * - If EazyPay is not installed on the device, displays a clear "App Not Installed" message + download button.
   */
  @Get('pay')
  @Header('Content-Type', 'text/html; charset=utf-8')
  handlePaymentDeepLink(@Query() query: Record<string, string>): string {
    const safe = (v?: string) =>
      String(v || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const vendorName = safe(query.vendorName || query.vn || 'Campus Vendor');
    const amountNum = Number(query.amount || query.a || 0);
    const amountFormatted = isNaN(amountNum)
      ? '0.00'
      : amountNum.toLocaleString('en-NG', { minimumFractionDigits: 2 });

    const params = new URLSearchParams();
    if (query.vendorId || query.v) params.set('vendorId', query.vendorId || query.v);
    if (query.vendorName || query.vn) params.set('vendorName', query.vendorName || query.vn);
    if (query.vendorPhone || query.vp) params.set('vendorPhone', query.vendorPhone || query.vp);
    if (query.amount || query.a) params.set('amount', query.amount || query.a);
    if (query.ref || query.r) params.set('ref', query.ref || query.r);
    if (query.ts || query.t) params.set('ts', query.ts || query.t);

    const qs = params.toString();
    const nativeDeepLink = `eazypay://pay?${qs}`;
    const expoHost = (query.expoHost || query.eh || '').replace(/[^a-zA-Z0-9.:_-]/g, '');
    const expoDeepLink = expoHost ? `exp://${expoHost}/--/pay?${qs}` : '';
    const primaryLink = expoDeepLink || nativeDeepLink;

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>EazyPay — Authorize Payment</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #0B0F19;
      color: #F8FAFC;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .card {
      width: 100%;
      max-width: 400px;
      background: #151C2C;
      border: 1px solid #334155;
      border-radius: 24px;
      padding: 28px 24px;
      text-align: center;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.5);
    }
    .badge {
      display: inline-block;
      background: rgba(0, 242, 254, 0.14);
      color: #00F2FE;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 1.5px;
      padding: 6px 12px;
      border-radius: 999px;
      margin-bottom: 16px;
    }
    h1 { font-size: 22px; font-weight: 800; margin-bottom: 8px; }
    .amount { font-size: 38px; font-weight: 900; color: #00F2FE; margin: 14px 0 6px; }
    .vendor { font-size: 14px; color: #94A3B8; margin-bottom: 22px; }
    .btn {
      display: block;
      width: 100%;
      padding: 15px 18px;
      border-radius: 14px;
      font-size: 15px;
      font-weight: 800;
      text-decoration: none;
      margin-bottom: 12px;
      border: none;
      cursor: pointer;
    }
    .btn-primary { background: #00F2FE; color: #0B0F19; }
    .btn-secondary { background: #1E293B; color: #F8FAFC; border: 1px solid #334155; }
    .status { font-size: 13px; color: #94A3B8; margin-bottom: 16px; line-height: 1.5; }
    .not-installed {
      display: none;
      margin-top: 16px;
      padding: 16px;
      border-radius: 14px;
      background: rgba(245, 158, 11, 0.12);
      border: 1px solid rgba(245, 158, 11, 0.4);
      color: #FCD34D;
      font-size: 13px;
      line-height: 1.5;
    }
    .not-installed strong { display: block; margin-bottom: 4px; font-size: 14px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">⚡ EAZYPAY SECURE QR</div>
    <h1>Authorize Payment</h1>
    <div class="amount">₦${amountFormatted}</div>
    <div class="vendor">To: <strong>${vendorName}</strong></div>
    <p class="status" id="statusText">Opening EazyPay app to authorize with your 4-digit PIN...</p>

    <a class="btn btn-primary" id="openAppBtn" href="${safe(primaryLink)}">Open EazyPay App</a>
    ${expoDeepLink ? `<a class="btn btn-secondary" href="${safe(nativeDeepLink)}">Open Standalone EazyPay Build</a>` : ''}

    <div class="not-installed" id="notInstalledBox">
      <strong>EazyPay App Not Installed</strong>
      It looks like you don't have the EazyPay app on this device yet. Install EazyPay (or Expo Go for testing) to complete this payment.
    </div>
  </div>

  <script>
    (function() {
      var target = ${JSON.stringify(primaryLink)};
      var hidden = false;
      document.addEventListener('visibilitychange', function() {
        if (document.hidden) hidden = true;
      });
      // Attempt automatic app launch
      window.location.href = target;
      // If still in browser after 1.8s, inform user the app is not installed
      setTimeout(function() {
        if (!hidden) {
          document.getElementById('statusText').textContent = 'Could not automatically open EazyPay.';
          document.getElementById('notInstalledBox').style.display = 'block';
        }
      }, 1800);
    })();
  </script>
</body>
</html>`;
  }
}
