'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, FileUp, Plus, Save, Sparkles, Brain, Check, RotateCcw } from 'lucide-react';
import { useToast } from '@/components/providers/AppProviders';
import { extractApiError, learningApi } from '@/lib/api';
import type { LearningTopicEntry } from '@/types/habiterra';

type QuizRun = { cards: LearningTopicEntry['flashcards']; index: number; correct: number; revealed: boolean };

export default function SmartNotesPage() {
  const router = useRouter();
  const { pushToast } = useToast();
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['learning-topics'], queryFn: learningApi.getTopics });
  const notes = useMemo(() => query.data?.topics ?? [], [query.data?.topics]);
  const [activeId, setActiveId] = useState('');
  const activeNote = notes.find((note) => note._id === activeId) || notes[0] || null;
  const [editedNoteId, setEditedNoteId] = useState<string | null>(null);
  const [subject, setSubject] = useState('Academics');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [cardFront, setCardFront] = useState('');
  const [cardBack, setCardBack] = useState('');
  const [suggestions, setSuggestions] = useState<Array<{ front: string; back: string }>>([]);
  const [quizRun, setQuizRun] = useState<QuizRun | null>(null);
  const [lastQuizScore, setLastQuizScore] = useState<number | null>(null);

  const editingActiveNote = Boolean(activeNote && editedNoteId === activeNote._id);
  const noteTitle = isCreating || editingActiveNote ? title : activeNote?.topic || '';
  const noteSubject = isCreating || editingActiveNote ? subject : activeNote?.subject || 'Academics';
  const noteBody = isCreating || editingActiveNote ? body : activeNote?.notes || '';
  const updateActiveDraft = (field: 'title' | 'subject' | 'body', value: string) => {
    if (activeNote && !isCreating && !editingActiveNote) {
      setTitle(field === 'title' ? value : activeNote.topic);
      setSubject(field === 'subject' ? value : activeNote.subject);
      setBody(field === 'body' ? value : activeNote.notes);
      setEditedNoteId(activeNote._id);
      return;
    }
    if (field === 'title') setTitle(value);
    else if (field === 'subject') setSubject(value);
    else setBody(value);
  };
  const selectNote = (noteId: string) => {
    setActiveId(noteId);
    setIsCreating(false);
    setEditedNoteId(null);
    setSuggestions([]);
    setQuizRun(null);
    setLastQuizScore(null);
  };

  const invalidate = () => {
    client.invalidateQueries({ queryKey: ['learning-topics'] });
    client.invalidateQueries({ queryKey: ['analytics-intelligence'] });
  };
  const createMutation = useMutation({
    mutationFn: () => learningApi.createTopic({ subject, topic: title.trim(), notes: body.trim() }),
    onSuccess: (created) => { invalidate(); setActiveId(created._id); setIsCreating(false); pushToast('Note saved.'); },
    onError: (error) => pushToast(extractApiError(error), 'error'),
  });
  const saveMutation = useMutation({
    mutationFn: () => activeNote ? learningApi.updateNote(activeNote._id, { subject: noteSubject, topic: noteTitle.trim(), notes: noteBody.trim() }) : Promise.reject(new Error('Select or create a note first.')),
    onSuccess: () => { invalidate(); setEditedNoteId(null); pushToast('Note updated.'); },
    onError: (error) => pushToast(extractApiError(error), 'error'),
  });
  const suggestMutation = useMutation({
    mutationFn: () => activeNote ? learningApi.generateNoteFlashcards(activeNote._id) : Promise.reject(new Error('Save the note before generating cards.')),
    onSuccess: (result) => { setSuggestions(result.cards); pushToast(result.source === 'gemini' ? 'Flashcard suggestions are ready to review.' : 'Rule-based flashcard suggestions are ready.'); },
    onError: (error) => pushToast(extractApiError(error), 'error'),
  });
  const addCardMutation = useMutation({
    mutationFn: ({ topicId, front, back }: { topicId: string; front: string; back: string }) => learningApi.addFlashcard(topicId, { front, back }),
    onSuccess: () => { invalidate(); setCardFront(''); setCardBack(''); pushToast('Flashcard saved to this note.'); },
    onError: (error) => pushToast(extractApiError(error), 'error'),
  });
  const quizMutation = useMutation({
    mutationFn: ({ topicId, total, correct }: { topicId: string; total: number; correct: number }) => learningApi.recordQuiz(topicId, { quizType: 'immediate', totalQuestions: total, correctCount: correct }),
    onSuccess: (_result, variables) => { invalidate(); setLastQuizScore(Math.round((variables.correct / variables.total) * 100)); setQuizRun(null); },
    onError: (error) => pushToast(extractApiError(error), 'error'),
  });

  const weakestNotes = useMemo(() => [...notes].filter((note) => note.quizAttempts.length > 0).sort((a, b) => a.masteryScore - b.masteryScore).slice(0, 3), [notes]);
  const startQuiz = () => {
    if (!activeNote || activeNote.flashcards.length === 0) return;
    setLastQuizScore(null);
    setQuizRun({ cards: [...activeNote.flashcards].sort(() => Math.random() - 0.5).slice(0, 10), index: 0, correct: 0, revealed: false });
  };
  const answerQuiz = (knewIt: boolean) => {
    if (!quizRun || !activeNote) return;
    const nextCorrect = quizRun.correct + (knewIt ? 1 : 0);
    const nextIndex = quizRun.index + 1;
    if (nextIndex >= quizRun.cards.length) quizMutation.mutate({ topicId: activeNote._id, total: quizRun.cards.length, correct: nextCorrect });
    else setQuizRun({ ...quizRun, index: nextIndex, correct: nextCorrect, revealed: false });
  };
  const loadFile = async (file?: File) => {
    if (!file) return;
    if (!/\.(txt|md|markdown)$/i.test(file.name)) { pushToast('Upload a plain text or Markdown file (.txt, .md).', 'error'); return; }
    if (file.size > 20_000) { pushToast('Keep uploaded notes under 20 KB so they fit safely in the note editor.', 'error'); return; }
    setIsCreating(true);
    setEditedNoteId(null);
    setActiveId('');
    setTitle(file.name.replace(/\.(txt|md|markdown)$/i, '').slice(0, 140));
    setBody(await file.text());
    pushToast('File loaded. Choose a subject and save the note.');
  };

  if (query.isLoading) return <div className="p-10 text-center text-sm text-[#907B67]">Loading Smart Notes…</div>;

  return (
    <div className="space-y-5">
      <div className="inline-flex rounded-full border border-[#D6BFA5]/60 bg-[#FFFDF9] p-1">
        <button onClick={() => { router.push('/focus'); window.dispatchEvent(new CustomEvent('habiterra-focus-mode-change', { detail: 'timer' })); }} className="rounded-full px-4 py-2 text-xs font-bold text-[#594536] hover:bg-[#F7F1E8]">Focus Timer</button>
        <button aria-current="page" className="rounded-full bg-[#244B3C] px-4 py-2 text-xs font-bold text-white">Smart Notes</button>
      </div>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs font-bold uppercase tracking-widest text-[#907B67]">Learn</p><h1 className="mt-1 text-2xl font-extrabold text-[#244B3C]">Smart Notes</h1><p className="mt-1 text-sm text-[#907B67]">Write or import notes, make recall cards, then quiz yourself to spot topics that need another pass.</p></div>
        <button onClick={() => { setIsCreating(true); setActiveId(''); setTitle(''); setSubject('Academics'); setBody(''); setSuggestions([]); setQuizRun(null); }} className="inline-flex items-center gap-2 rounded-xl bg-[#244B3C] px-4 py-2.5 text-sm font-bold text-white"><Plus className="h-4 w-4" />Create note</button>
      </header>

      <div className="grid gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <section className="habiterra-panel p-4"><h2 className="mb-3 text-sm font-bold text-[#244B3C]">Your notes</h2>{notes.length ? <div className="space-y-2">{notes.map((note) => <button key={note._id} onClick={() => selectNote(note._id)} className={`w-full rounded-xl border p-3 text-left ${activeNote?._id === note._id && !isCreating ? 'border-[#244B3C] bg-[#E8EFE5]' : 'border-[#E7D4BF] bg-white'}`}><span className="block truncate text-sm font-bold text-[#244B3C]">{note.topic}</span><span className="text-xs text-[#907B67]">{note.subject} · {note.flashcards.length} cards</span></button>)}</div> : <p className="text-xs text-[#907B67]">No notes yet. Create one or upload a text file.</p>}</section>
          <section className="habiterra-panel p-4"><h2 className="mb-2 inline-flex items-center gap-2 text-sm font-bold text-[#244B3C]"><Brain className="h-4 w-4" />Topics to revisit</h2>{weakestNotes.length ? <div className="space-y-2">{weakestNotes.map((note) => <button key={note._id} onClick={() => selectNote(note._id)} className="block w-full rounded-xl bg-[#F7F1E8] p-3 text-left"><span className="block text-xs font-bold text-[#244B3C]">{note.topic}</span><span className="text-[11px] text-[#907B67]">{note.subject} · {note.masteryScore}% mastery</span></button>)}</div> : <p className="text-xs text-[#907B67]">Take a quiz on a note to see which topics may need more practice.</p>}</section>
        </aside>

        <main className="space-y-4">
          <section className="habiterra-panel space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold text-[#244B3C]">{isCreating ? 'Create a note' : activeNote ? 'Note editor' : 'Start your first note'}</h2><label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#D6BFA5] bg-white px-3 py-2 text-xs font-bold text-[#244B3C]"><FileUp className="h-4 w-4" />Upload .txt / .md<input type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" className="hidden" onChange={(event) => { void loadFile(event.target.files?.[0]); event.currentTarget.value = ''; }} /></label></div>
            <div className="grid gap-3 sm:grid-cols-[1fr_220px]"><label className="text-xs font-bold text-[#594536]">Note title<input value={noteTitle} maxLength={140} onChange={(event) => updateActiveDraft('title', event.target.value)} placeholder="e.g. Photosynthesis — lecture 3" className="mt-1 w-full rounded-xl border border-[#D6BFA5] bg-white px-3 py-2.5 text-sm font-normal" /></label><label className="text-xs font-bold text-[#594536]">Subject<input value={noteSubject} maxLength={80} onChange={(event) => updateActiveDraft('subject', event.target.value)} placeholder="e.g. Biology" className="mt-1 w-full rounded-xl border border-[#D6BFA5] bg-white px-3 py-2.5 text-sm font-normal" /></label></div>
            <label className="block text-xs font-bold text-[#594536]">Your notes<textarea value={noteBody} maxLength={20000} onChange={(event) => updateActiveDraft('body', event.target.value)} rows={10} placeholder="Type your class notes, definitions, examples, or questions here…" className="mt-1 w-full resize-y rounded-xl border border-[#D6BFA5] bg-white px-3 py-3 text-sm font-normal leading-6" /></label>
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-[11px] text-[#907B67]">{noteBody.length.toLocaleString()} / 20,000 characters · saved to your account</span><button disabled={!noteTitle.trim() || !noteBody.trim() || createMutation.isPending || saveMutation.isPending} onClick={() => isCreating || !activeNote ? createMutation.mutate() : saveMutation.mutate()} className="inline-flex items-center gap-2 rounded-xl bg-[#244B3C] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"><Save className="h-4 w-4" />{createMutation.isPending || saveMutation.isPending ? 'Saving…' : 'Save note'}</button></div>
          </section>

          {activeNote && !isCreating && <>
            <section className="habiterra-panel p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-bold text-[#244B3C]">Flashcards from this note</h2><p className="text-xs text-[#907B67]">Generate reviewable suggestions from this note, or add your own question and answer.</p></div><button disabled={!activeNote.notes.trim() || noteBody.trim() !== activeNote.notes.trim() || suggestMutation.isPending} onClick={() => suggestMutation.mutate()} className="inline-flex items-center gap-2 rounded-xl border border-[#D6BFA5] px-3 py-2 text-xs font-bold text-[#244B3C] disabled:opacity-50"><Sparkles className="h-4 w-4" />{suggestMutation.isPending ? 'Creating…' : 'Create cards from note'}</button></div>
              {suggestions.length > 0 && <div className="mt-4 space-y-2">{suggestions.map((card, index) => <div key={`${card.front}-${index}`} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7F1E8] p-3"><div className="min-w-0 flex-1"><p className="text-xs font-bold text-[#244B3C]">{card.front}</p><p className="mt-1 text-xs text-[#594536]">{card.back}</p></div><button onClick={() => addCardMutation.mutate({ topicId: activeNote._id, ...card })} className="rounded-lg bg-[#244B3C] px-3 py-1.5 text-xs font-bold text-white">Add card</button></div>)}</div>}
              <div className="mt-4 grid gap-2 sm:grid-cols-2"><input value={cardFront} onChange={(event) => setCardFront(event.target.value)} placeholder="Question / front" className="rounded-xl border border-[#D6BFA5] px-3 py-2 text-sm" /><input value={cardBack} onChange={(event) => setCardBack(event.target.value)} placeholder="Answer / back" className="rounded-xl border border-[#D6BFA5] px-3 py-2 text-sm" /><button disabled={!cardFront.trim() || !cardBack.trim()} onClick={() => addCardMutation.mutate({ topicId: activeNote._id, front: cardFront, back: cardBack })} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#A8B9A0]/35 px-3 py-2 text-xs font-bold text-[#244B3C] disabled:opacity-50 sm:col-span-2"><Plus className="h-4 w-4" />Add my own card</button></div>
              {activeNote.flashcards.length > 0 && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E7D4BF] pt-4"><p className="text-xs text-[#907B67]">{activeNote.flashcards.length} cards · mastery {activeNote.masteryScore}%</p><button onClick={startQuiz} className="inline-flex items-center gap-2 rounded-xl bg-[#244B3C] px-4 py-2 text-xs font-bold text-white"><Brain className="h-4 w-4" />Take quiz</button></div>}
            </section>
            {quizRun && <section className="habiterra-panel p-5"><div className="flex items-center justify-between"><h2 className="text-sm font-bold text-[#244B3C]">Recall quiz · {quizRun.index + 1}/{quizRun.cards.length}</h2><button onClick={() => setQuizRun(null)} className="text-xs font-bold text-[#907B67]">Exit</button></div><div className="mt-3 rounded-xl bg-[#F7F1E8] p-4"><p className="text-sm font-bold text-[#244B3C]">{quizRun.cards[quizRun.index].front}</p>{quizRun.revealed && <p className="mt-3 text-sm text-[#594536]">{quizRun.cards[quizRun.index].back}</p>}</div>{!quizRun.revealed ? <button onClick={() => setQuizRun({ ...quizRun, revealed: true })} className="mt-3 rounded-xl border border-[#D6BFA5] px-4 py-2 text-xs font-bold text-[#244B3C]">Reveal answer</button> : <div className="mt-3 flex gap-2"><button onClick={() => answerQuiz(false)} className="rounded-xl border border-[#D6BFA5] px-4 py-2 text-xs font-bold text-[#594536]"><RotateCcw className="mr-1 inline h-3.5 w-3.5" />Need practice</button><button onClick={() => answerQuiz(true)} disabled={quizMutation.isPending} className="rounded-xl bg-[#244B3C] px-4 py-2 text-xs font-bold text-white"><Check className="mr-1 inline h-3.5 w-3.5" />I knew it</button></div>}</section>}
            {lastQuizScore !== null && <p className="rounded-xl bg-[#E8EFE5] p-3 text-sm font-bold text-[#244B3C]">Latest quiz: {lastQuizScore}% · use the topics list to revisit weaker notes.</p>}
          </>}
          {!activeNote && !isCreating && <section className="habiterra-panel p-8 text-center"><BookOpen className="mx-auto h-8 w-8 text-[#A8B9A0]" /><p className="mt-2 font-bold text-[#244B3C]">Your notes, cards, and quizzes in one place</p><p className="mt-1 text-sm text-[#907B67]">Create a note to begin. You can type notes or import a plain text / Markdown file.</p></section>}
        </main>
      </div>
    </div>
  );
}
