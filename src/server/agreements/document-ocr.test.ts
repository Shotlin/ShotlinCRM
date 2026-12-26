// @vitest-environment node
import { expect, it } from 'vitest';
import { checkDocumentNumber, validGstin } from './document-ocr';

const valid = '27ABCDE1234F1Z0';
const read = (text: string, score = 0.99) => ({ pages: [[{ text, score }]], ms: 10 });
it('checks the last digit and never substitutes I for 1', () => {
  expect(validGstin(valid)).toBe(true);
  expect(validGstin('27ABCDE1234FIZ0')).toBe(false);
  expect(validGstin('27ABCDE1234F1Z1')).toBe(false);
  expect(validGstin('')).toBe(false);
});
it('keeps a high-confidence number consistent across two scans', () => {
  expect(checkDocumentNumber([read('GSTIN: 27ABCDE 1234F1Z0'),read(valid)], valid)).toEqual({ok:true,gstin:valid});
  expect(checkDocumentNumber([read(valid)],'')).toEqual({ok:true,gstin:valid});
});
it('flags conflicts, missing certificate numbers and uncertain scans', () => {
  for (const set of [[read('GSTIN')], [read(valid,.7)], [read(valid),read('29AAAAA0000A1ZY')], [read('27ABCDE1234FIZ0')], []]) {
    expect(checkDocumentNumber(set,valid).ok).toBe(false);
  }
  expect(checkDocumentNumber([read(valid)],'29AAAAA0000A1ZY').ok).toBe(false);
  expect(checkDocumentNumber([read('Goods and Services Tax')],'').ok).toBe(false);
  expect(checkDocumentNumber([read('Business registration')],'')).toEqual({ok:true,gstin:''});
});
