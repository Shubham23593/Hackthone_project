import { NextFunction, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import {
  addFlashcardToTopic,
  createLearningTopic,
  listUserLearningTopics,
  recordQuizAttempt,
  reviewFlashcardSm2,
  suggestFlashcardsFromNote,
  updateLearningNote,
} from '../services/learningService';
import { recordLearningGardenActivity } from '../services/islandProductivityService';
import { AppError } from '../utils/appHelpers';

export async function getLearningTopics(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const data = await listUserLearningTopics(req.userId!);
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function patchLearningNote(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const topic = await updateLearningNote({ userId: req.userId!, topicId: String(req.params.id), ...req.body });
    res.json({ success: true, topic });
  } catch (err) { next(err); }
}

export async function postGenerateNoteFlashcards(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const data = await listUserLearningTopics(req.userId!);
    const topic = data.topics.find((entry) => entry._id.toString() === String(req.params.id));
    if (!topic) throw new AppError('Note not found', 404, 'TOPIC_NOT_FOUND');
    const suggestions = await suggestFlashcardsFromNote({ subject: topic.subject, topic: topic.topic, notes: topic.notes });
    res.json({ success: true, ...suggestions });
  } catch (err) { next(err); }
}

export async function postLearningTopic(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const topic = await createLearningTopic({
      userId: req.userId!,
      subject: req.body.subject,
      topic: req.body.topic,
      notes: req.body.notes,
    });
    res.status(201).json({ success: true, topic });
  } catch (err) {
    next(err);
  }
}

export async function postFlashcard(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const topic = await addFlashcardToTopic({
      userId: req.userId!,
      topicId: String(req.params.id),
      front: req.body.front,
      back: req.body.back,
    });
    res.status(201).json({ success: true, topic });
  } catch (err) {
    next(err);
  }
}

export async function postFlashcardReview(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const result = await reviewFlashcardSm2({
      userId: req.userId!,
      topicId: String(req.params.id),
      cardId: String(req.params.cardId),
      quality: req.body.quality,
    });
    const knowledgeGarden = await recordLearningGardenActivity({ userId: req.userId!, kind: 'review' });
    res.json({ success: true, ...result, knowledgeGarden });
  } catch (err) {
    next(err);
  }
}

export async function postQuizAttempt(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const topic = await recordQuizAttempt({
      userId: req.userId!,
      topicId: String(req.params.id),
      quizType: req.body.quizType,
      totalQuestions: req.body.totalQuestions,
      correctCount: req.body.correctCount,
    });
    const knowledgeGarden = await recordLearningGardenActivity({
      userId: req.userId!,
      kind: 'quiz',
      correct: req.body.totalQuestions > 0 && req.body.correctCount / req.body.totalQuestions >= 0.6,
    });
    res.status(201).json({ success: true, topic, knowledgeGarden });
  } catch (err) {
    next(err);
  }
}
