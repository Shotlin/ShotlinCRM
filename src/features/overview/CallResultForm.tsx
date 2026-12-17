'use client';

import { useState, type FormEvent } from 'react';

type Outcome = 'talked' | 'no_answer' | 'later';
type Props = {
  meeting: { leadId: string; name: string; outcome: string | null; note: string; proposal: string | null };
  onSaved: () => void;
};

const OUTCOMES: [Outcome, string][] = [['talked', 'We talked'], ['no_answer', 'No answer'], ['later', 'Call later']];
const PROPOSAL = [['', 'Not asked'], ['wanted', 'They want it'], ['sent', 'I sent it']];

// What the founder marks after a call. Nothing here is sent to the customer.
export function CallResultForm({ meeting, onSaved }: Props) {
  const [outcome, setOutcome] = useState<Outcome>(meeting.outcome === 'no_answer' ? 'no_answer' : 'talked');
  const [note, setNote] = useState(meeting.note);
  const [againAt, setAgainAt] = useState('');
  const [proposal, setProposal] = useState(meeting.proposal ?? '');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setProblem('');
    try {
      const response = await fetch('/api/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadId: meeting.leadId,
          outcome,
          note,
          // The picker gives a time without a zone; calls are booked in India time.
          againAt: outcome === 'later' && againAt ? `${againAt}:00+05:30` : undefined,
          proposal: outcome === 'talked' ? proposal : '',
        }),
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error ?? 'Could not save. Try again.');
      onSaved();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Could not save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="call-result" onSubmit={submit}>
      <fieldset>
        <legend>What happened with {meeting.name || 'this customer'}?</legend>
        {OUTCOMES.map(([value, label]) => (
          <label key={value}>
            <input type="radio" name={`outcome-${meeting.leadId}`} checked={outcome === value} onChange={() => setOutcome(value)} />
            {label}
          </label>
        ))}
      </fieldset>
      {outcome === 'later' ? (
        <label className="field">
          Call again at (India time)
          <input type="datetime-local" required value={againAt} onChange={(event) => setAgainAt(event.target.value)} />
        </label>
      ) : null}
      <label className="field">
        Notes for you (not sent to the customer)
        <textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="What they asked, budget, when they start" />
      </label>
      {outcome === 'talked' ? (
        <fieldset>
          <legend>Proposal (you make and send it yourself)</legend>
          {PROPOSAL.map(([value, label]) => (
            <label key={value}>
              <input type="radio" name={`proposal-${meeting.leadId}`} checked={proposal === value} onChange={() => setProposal(value)} />
              {label}
            </label>
          ))}
        </fieldset>
      ) : null}
      {problem ? <p className="problem" role="alert">{problem}</p> : null}
      <button type="submit" className="save" disabled={saving}>
        {saving ? 'Saving…' : 'Save'}
      </button>
    </form>
  );
}
