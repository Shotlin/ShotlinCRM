import { describe, expect, it } from 'vitest';
import { countVariables, describeTemplate, renderTemplateText } from './templates';

describe('templates', () => {
  it('counts and fills body variables', () => {
    expect(countVariables('Hi {{1}}, meeting on {{2}} at {{3}}')).toBe(3);
    expect(renderTemplateText('Hi {{1}}, see you {{2}}', ['Aman', 'Monday'])).toBe('Hi Aman, see you Monday');
  });
  it('marks templates with media headers as not supported yet', () => {
    const plain = describeTemplate({ name: 'a', language: 'en', components: [{ type: 'BODY', text: 'Hi {{1}}' }] });
    expect(plain).toMatchObject({ supported: true, variableCount: 1 });
    const media = describeTemplate({ name: 'b', language: 'en', components: [{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: 'Hi' }] });
    expect(media.supported).toBe(false);
  });
});
