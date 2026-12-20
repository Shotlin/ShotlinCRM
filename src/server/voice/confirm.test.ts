import { describe, expect, it } from 'vitest';
import { confirmed, matchCustomer } from './confirm';

describe('proposal confirmation on a call', () => {
  it('accepts only a clear yes', () => {
    for (const text of ['हाँ भेज दो', 'haan bhej do', 'yes send it', 'ठीक है', 'ok']) expect(confirmed(text), text).toBe(true);
    for (const text of ['नहीं', 'nahi abhi mat bhejo', 'ruko ek minute', 'galat number hai', 'multi vendor change karo', 'क्या price है']) expect(confirmed(text), text).toBe(false);
  });
  it('finds a customer by name or last digits and never guesses', () => {
    const rows = [{ name: 'Harsh Verma', phone: '+917745983343' }, { name: 'Harsh Jain', phone: '+919896424111' }, { name: 'Santosh', phone: '+919000000001' }];
    expect(matchCustomer(rows, 'harsh')).toHaveLength(2);
    expect(matchCustomer(rows, 'Harsh 3343')).toEqual([rows[0]]);
    expect(matchCustomer(rows, '4111')).toEqual([rows[1]]);
    expect(matchCustomer(rows, 'Harsh, last 4 digits 3343')).toEqual([rows[0]]);
    expect(matchCustomer(rows, 'Ramesh 3343')).toHaveLength(0);
    expect(matchCustomer(rows, 'ha')).toHaveLength(0);
    expect(matchCustomer(rows, 'Ramesh')).toHaveLength(0);
  });
});
