'use client';

import React, { useState } from 'react';

export default function QuizGenerator({ defaultNum = 5 }) {
  const [topic, setTopic] = useState('');
  const [numQuestions, setNumQuestions] = useState(defaultNum);
  const [loading, setLoading] = useState(false);
  const [questions, setQuestions] = useState(null);
  const [selected, setSelected] = useState({});
  const [score, setScore] = useState(null);
  const [error, setError] = useState(null);

  async function generate() {
    setLoading(true);
    setError(null);
    setQuestions(null);
    try {
      const res = await fetch('/api/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, numQuestions }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to generate quiz');
      setQuestions(data.questions);
      setScore(null);
      setSelected({});
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function selectAnswer(qIdx, optIdx) {
    setSelected(prev => ({ ...prev, [qIdx]: optIdx }));
  }

  function submitAnswers() {
    if (!questions) return;
    let correct = 0;
    questions.forEach((q, i) => {
      if (selected[i] === q.correctIndex) correct++;
    });
    setScore({ correct, total: questions.length });
  }

  return (
    <div style={{ maxWidth: 720 }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <input style={{ flex: 1 }} value={topic} onChange={e => setTopic(e.target.value)} placeholder="Enter topic (e.g., JavaScript closures)" />
        <input style={{ width: 80 }} type="number" min={1} max={10} value={numQuestions} onChange={e => setNumQuestions(Number(e.target.value))} />
        <button onClick={generate} disabled={!topic || loading}>{loading ? 'Generating...' : 'Generate'}</button>
      </div>
      {error && <div style={{ color: 'red' }}>{error}</div>}

      {questions && questions.map((q, i) => (
        <div key={i} style={{ marginBottom: 16, padding: 12, border: '1px solid #eee', borderRadius: 6 }}>
          <div style={{ fontWeight: '600' }}>{i + 1}. {q.question}</div>
          <ul style={{ listStyle: 'none', paddingLeft: 0 }}>
            {q.options.map((opt, idx) => (
              <li key={idx} style={{ marginTop: 6 }}>
                <label style={{ cursor: 'pointer' }}>
                  <input type="radio" name={`q-${i}`} checked={selected[i] === idx} onChange={() => selectAnswer(i, idx)} />
                  <span style={{ marginLeft: 8 }}>{opt}</span>
                </label>
              </li>
            ))}
          </ul>
          {score && (selected[i] !== undefined) && (
            <div style={{ marginTop: 8 }}>
              <strong>Correct answer:</strong> {q.options[q.correctIndex]} — <em>{q.explanation}</em>
            </div>
          )}
          {q.sources && q.sources.length > 0 && (
            <div style={{ marginTop: 8, fontSize: 12, color: '#555' }}>
              Sources: {q.sources.map((s, si) => <a key={si} href={s} target="_blank" rel="noreferrer">{s}</a>).reduce((prev, curr) => [prev, ', ', curr])}
            </div>
          )}
        </div>
      ))}

      {questions && (
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={submitAnswers}>Submit</button>
          <button onClick={() => { setQuestions(null); setSelected({}); setScore(null); }}>Clear</button>
          {score && <div style={{ marginLeft: 'auto' }}>Score: {score.correct}/{score.total}</div>}
        </div>
      )}
    </div>
  );
}
