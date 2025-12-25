import QuizGenerator from '../../../../components/quiz-generator';

export const metadata = { title: 'Quiz Generator' };

export default function Page() {
  return (
    <main style={{ padding: 24 }}>
      <h1>Quiz Generator (Demo)</h1>
      <p>Generate quizzes on any topic using Google search + OpenAI (server-side).</p>
      <QuizGenerator defaultNum={5} />
    </main>
  );
}
