import crypto from 'crypto';

export function getPaymentGatewayConfig() {
  const keyId = process.env.RAZORPAY_KEY_ID || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
  const configured = Boolean(keyId && keySecret);
  const provider = configured ? 'RAZORPAY' : 'SANDBOX';
  return {
    provider,
    configured,
    keyId: configured ? keyId : null,
    modeLabel: configured
      ? 'Razorpay Live/Test Gateway'
      : 'Sandbox Verification Mode (Configure RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET for live payments)',
  };
}

export function verifyRazorpaySignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return false;
  const generated = crypto
    .createHmac('sha256', secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest('hex');
  return crypto.timingSafeEqual(Buffer.from(generated), Buffer.from(params.signature));
}

export function verifyRazorpayWebhook(rawBody: string, signatureHeader: string): boolean {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret || !signatureHeader) return false;
  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signatureHeader));
  } catch {
    return false;
  }
}

export function createSandboxVerificationToken(orderRef: string, amount: number): string {
  const secret = process.env.JWT_SECRET || 'imperial-express-sandbox';
  return crypto
    .createHmac('sha256', secret)
    .update(`${orderRef}:${amount.toFixed(2)}`)
    .digest('hex')
    .slice(0, 24)
    .toUpperCase();
}
