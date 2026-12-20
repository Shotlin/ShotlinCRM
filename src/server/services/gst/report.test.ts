import { describe, expect, it } from 'vitest';
import { buildGstReport, type ReportDoc } from './report';

const base = { cancelled: false, gstin: null, stateName: 'Gujarat', stateCode: '24', project: 'P', taxRatePct: 18, cgstMinor: 0, sgstMinor: 0, receivedMinor: 0, lastPaidAt: null, advanceTaxableMinor: 0, advanceRef: null, status: 'sent' };
const doc = (o: Partial<ReportDoc> & Pick<ReportDoc, 'docNo' | 'docType' | 'issuedAt' | 'taxableMinor' | 'client'>): ReportDoc => {
  const tax = Math.round(o.taxableMinor * 0.18);
  return { ...base, igstMinor: tax, taxMinor: tax, grandMinor: o.taxableMinor + tax, ...o };
};
const d = (iso: string) => new Date(`${iso}T00:00:00+05:30`);

describe('GST report', () => {
  const adv = doc({ docNo: 'SL/ADV/26-27/101', docType: 'advance', issuedAt: d('2026-05-19'), taxableMinor: 1500000, client: 'Bakaloo', gstin: '24ABFFB1171P1ZD', status: 'paid', receivedMinor: 1770000, lastPaidAt: d('2026-05-19') });
  const fin = doc({ docNo: 'SL/INV/26-27/102', docType: 'final', issuedAt: d('2026-07-06'), taxableMinor: 1499900, client: 'Bakaloo', gstin: '24ABFFB1171P1ZD', advanceTaxableMinor: 1500000, advanceRef: 'SL/ADV/26-27/101 dated 19 May 2026' });
  const unpaid = doc({ docNo: 'SL/ADV/26-27/106', docType: 'advance', issuedAt: d('2026-10-01'), taxableMinor: 2000000, client: 'Bakaloo' });
  const draft = doc({ docNo: 'SL/ADV/26-27/105', docType: 'advance', issuedAt: d('2026-09-29'), taxableMinor: 900000, client: 'Empire', status: 'draft' });
  const b2c = doc({ docNo: 'SL/INV/26-27/101', docType: 'final', issuedAt: d('2026-05-13'), taxableMinor: 2999900, client: 'Radha' });
  const report = buildGstReport([adv, fin, unpaid, draft, b2c], [{ date: d('2026-08-10'), gstMinor: 50000, itcEligible: true }], '26-27', d('2026-10-28'));

  it('puts each document in the right quarter', () => {
    const [q1, q2, q3] = report.quarters;
    expect(q1.total.taxableMinor).toBe(1500000 + 2999900);
    expect(q2.total.taxableMinor).toBe(1499900);
    expect(q3.total.count).toBe(0);
  });
  it('splits B2B and B2C by GSTIN', () => {
    expect(report.quarters[0].b2b.taxableMinor).toBe(1500000);
    expect(report.quarters[0].b2c.taxableMinor).toBe(2999900);
  });
  it('keeps unpaid advances and drafts out of the totals but lists them', () => {
    expect(report.excluded.map((e) => e.docNo).sort()).toEqual(['SL/ADV/26-27/105', 'SL/ADV/26-27/106']);
    expect(report.year.count).toBe(3);
  });
  it('shows the advance adjusted in the later quarter and where its GST was paid', () => {
    const [adj] = report.quarters[1].adjustments;
    expect(adj.advanceDocNo).toBe('SL/ADV/26-27/101');
    expect(adj.advanceQuarter).toBe('Q1');
    expect(adj.gstAlreadyPaidMinor).toBe(270000);
    expect(report.openAdvances).toHaveLength(0);
  });
  it('subtracts input tax credit from the tax payable', () => {
    expect(report.quarters[1].itcMinor).toBe(50000);
    expect(report.quarters[1].netPayableMinor).toBe(report.quarters[1].total.taxMinor - 50000);
    expect(report.quarters[1].state).toBe('past');
    expect(report.quarters[2].state).toBe('current');
  });
  it('carries unused credit forward', () => {
    const r = buildGstReport([adv], [{ date: d('2026-08-10'), gstMinor: 900000, itcEligible: true }], '26-27', d('2026-10-28'));
    expect(r.quarters[0].netPayableMinor).toBe(270000);
    expect(r.quarters[1].creditLeftMinor).toBe(900000);
    expect(r.quarters[2].creditBroughtMinor).toBe(900000);
    expect(r.quarters[2].netPayableMinor).toBe(0);
  });
});

it('distinguishes GST on two part payments from output tax and the unpaid extras', () => {
  const common = { client: 'Shop', issuedAt: d('2026-12-19') };
  const advance = doc({ ...common, docNo: 'SL/ADV/26-27/105', docType: 'advance', taxableMinor: 2000000, receivedMinor: 2360000, lastPaidAt: d('2026-10-06'), issuedAt: d('2026-10-03') });
  const final = doc({ ...common, docNo: 'SL/INV/26-27/105', docType: 'final', taxableMinor: 4000000, receivedMinor: 4300000, advanceTaxableMinor: 2000000, advanceRef: advance.docNo });
  const extra = doc({ ...common, docNo: 'SL/INV/26-27/106', docType: 'regular', taxableMinor: 2200000 });
  const report = buildGstReport([advance, final, extra], [], '26-27');
  expect(report.year).toMatchObject({ grossMinor: 9676000, taxMinor: 1476000, collectedTaxMinor: 1015932 });
  expect(report.quarters[2].docs.map(row => row.collectedTaxMinor)).toEqual([360000, 655932, 0]);
  expect(report.netPayableMinor).toBe(1476000);
  const mismatch = buildGstReport([advance, { ...final, advanceTaxableMinor: 5644068 }], [], '26-27');
  expect(mismatch.quarters[2].adjustments[0]).toMatchObject({ unmatchedTaxableMinor: 3644068, gstAlreadyPaidMinor: 360000 });
});

it('keeps unpaid final invoices in output GST without reporting cash collected', () => {
  const final = doc({ docNo: 'SL/INV/26-27/105', docType: 'final', issuedAt: d('2026-12-19'), client: 'Shop', taxableMinor: 355932 });
  for (const [receivedMinor, paymentStatus, collectedTaxMinor] of [[0, 'Unpaid', 0], [210000, 'Partially paid', 32034], [420000, 'Paid', 64068]] as const) {
    const report = buildGstReport([{ ...final, receivedMinor }], [], '26-27');
    expect(report.quarters[2].docs[0]).toMatchObject({ paymentStatus, receivedMinor, collectedTaxMinor, balanceMinor: 420000 - receivedMinor });
    expect(report.year.collectedTaxMinor).toBe(collectedTaxMinor);
    expect(report.netPayableMinor).toBe(64068);
  }
});

it('keeps matching ADV and INV serials separate and reconciles only explicitly credited payments', () => {
  const common = { client: 'Shop', clientId: 'shop', issuedAt: d('2026-12-19') };
  const advance = doc({ ...common, docNo: 'SL/ADV/26-27/105', docType: 'advance', taxableMinor: 2000000, receivedMinor: 2360000, lastPaidAt: d('2026-10-06'), issuedAt: d('2026-10-03') });
  const final = doc({ ...common, docNo: 'SL/INV/26-27/105', docType: 'final', taxableMinor: 355932, advanceTaxableMinor: 5644068, advanceRef: advance.docNo + ' + part payments' });
  const extra = doc({ ...common, docNo: 'SL/INV/26-27/106', docType: 'regular', taxableMinor: 2200000 });
  const credited = { ...common, docType: 'regular' as const, reference: 'Credited in ' + final.docNo };
  const second = doc({ ...credited, docNo: 'SL/INV/26-27/108', taxableMinor: 2372882, grandMinor: 2800000, receivedMinor: 2800000, lastPaidAt: d('2026-11-22') });
  const third = doc({ ...credited, docNo: 'SL/INV/26-27/109', taxableMinor: 1271186, grandMinor: 1500000, receivedMinor: 1500000, lastPaidAt: d('2026-12-05') });
  const quarter = (last: ReportDoc) => buildGstReport([advance, final, extra, second, last], [], '26-27').quarters[2];
  const q = quarter(third);
  expect(q.docs.filter(row => row.balanceMinor > 0).map(row => row.docNo)).toEqual([final.docNo, extra.docNo]);
  expect(q.docs[0]).toMatchObject({ lastReceivedOn: '2026-10-06', paymentStatus: 'Paid' });
  expect(q.adjustments[0]).toMatchObject({ creditedInvoices: [second.docNo, third.docNo], unmatchedTaxableMinor: 0 });
  expect(q.total).toMatchObject({ taxMinor: 1476000, collectedTaxMinor: 1015932, grossMinor: 9676000 });
  for (const changes of [{clientId: 'another'}, {receivedMinor: 0}, {reference: 'Credited in SL/INV/26-27/1050'}]) {
    expect(quarter({ ...third, ...changes }).adjustments[0].unmatchedTaxableMinor).toBe(3644068);
  }
});

it('keeps three advances open until the referenced balance draft is actually issued', () => {
  const common = {client: 'Shop', clientId: 'shop', issuedAt: d('2026-12-20')};
  const receipts = [[105,2000000,2360000],[108,2372882,2800000],[109,1271186,1500000]].map(([n,taxableMinor,grandMinor]) =>
    doc({...common, docType:'advance', docNo:'SL/ADV/26-27/'+n, taxableMinor, grandMinor, receivedMinor:grandMinor, lastPaidAt:common.issuedAt}));
  const final = doc({...common, docType:'final', docNo:'SL/INV/26-27/110', taxableMinor:355932, advanceTaxableMinor:5644068, advanceRef:receipts.map(r=>r.docNo).join(', ')});
  const draft = buildGstReport([...receipts,{...final,status:'draft'}], [], '26-27');
  expect(draft.openAdvances).toHaveLength(3);
  expect(draft.year.taxMinor).toBe(1015932);
  const issued = buildGstReport([...receipts,final], [], '26-27');
  expect(issued.openAdvances).toHaveLength(0);
  expect(issued.year.taxMinor).toBe(1080000);
  expect(issued.quarters[2].adjustments[0].unmatchedTaxableMinor).toBe(0);
});
