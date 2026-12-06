import { NextResponse } from 'next/server';
export async function GET() {
  try {
    // Frankfurter does not publish AED; its live AUD/USD rate is converted using the AED/USD peg.
    const response = await fetch('https://api.frankfurter.app/latest?from=AUD&to=USD', {next:{revalidate:3600}, signal:AbortSignal.timeout(6000)});
    if (!response.ok) throw new Error('Rate unavailable');
    const body = await response.json();
    if (!Number.isFinite(body.rates?.USD)) throw new Error('Invalid rate');
    return NextResponse.json({ rate:body.rates.USD * 3.6725, date:body.date, note:'Indicative AUD/AED via Frankfurter AUD/USD and the AED/USD peg; provider and card rates may differ.' });
  } catch { return NextResponse.json({error:'Live exchange rate unavailable.'},{status:503}); }
}
