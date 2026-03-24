export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  userId: string;
  createdAt: any; // Firestore Timestamp
}

export interface Question {
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  type: 'multiple-choice' | 'true-false' | 'short-answer' | 'fill-in-the-blanks';
}

export interface Quiz {
  id: string;
  title: string;
  content: string;
  questions: Question[];
  score?: number;
  difficulty?: 'easy' | 'medium' | 'hard';
  folderId?: string;
  userId: string;
  createdAt: any; // Firestore Timestamp
}

export interface Lesson {
  id: string;
  title: string;
  content: string;
  folderId?: string;
  userId: string;
  createdAt: any; // Firestore Timestamp
}

export interface Progress {
  id: string;
  subject: string;
  masteryLevel: number;
  lastScore?: number;
  attempts?: number;
  needsReview?: boolean;
  userId: string;
}
