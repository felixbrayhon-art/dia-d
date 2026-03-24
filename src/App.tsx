/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Plus, 
  Folder as FolderIcon, 
  FileText, 
  BookOpen, 
  ChevronRight, 
  ChevronLeft, 
  MoreVertical, 
  Search, 
  LogOut, 
  User, 
  CheckCircle, 
  XCircle, 
  AlertCircle, 
  TrendingUp, 
  BarChart2, 
  ArrowRight, 
  Brain, 
  FolderPlus, 
  Trash2, 
  Clock, 
  Award, 
  Book, 
  HelpCircle, 
  Loader2, 
  Check, 
  X, 
  LayoutDashboard, 
  Settings, 
  Menu, 
  X as CloseIcon,
  Download
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut, 
  User as FirebaseUser 
} from 'firebase/auth';
import { 
  collection, 
  addDoc, 
  query, 
  where, 
  onSnapshot, 
  serverTimestamp, 
  doc, 
  updateDoc, 
  deleteDoc, 
  orderBy, 
  limit, 
  getDocs, 
  getDocFromServer 
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { cn } from './lib/utils';
import { generateQuiz, generateLesson, analyzeDifficulty } from './services/geminiService';
import ReactMarkdown from 'react-markdown';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

// --- Types ---
import { Folder, Quiz, Lesson, Progress, Question } from './types';

// --- Components ---

const Button = ({ 
  children, 
  variant = 'primary', 
  size = 'md', 
  className, 
  isLoading, 
  ...props 
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { 
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'; 
  size?: 'sm' | 'md' | 'lg'; 
  isLoading?: boolean; 
}) => {
  const variants = {
    primary: 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm',
    secondary: 'bg-amber-500 text-white hover:bg-amber-600 shadow-sm',
    outline: 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
    ghost: 'text-slate-600 hover:bg-slate-100',
    danger: 'bg-rose-500 text-white hover:bg-rose-600 shadow-sm',
  };

  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-6 py-3 text-base',
  };

  return (
    <button 
      className={cn(
        'inline-flex items-center justify-center rounded-lg font-medium transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed',
        variants[variant],
        sizes[size],
        className
      )}
      disabled={isLoading}
      {...props}
    >
      {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
};

const Card = ({ children, className, onClick }: { children: React.ReactNode; className?: string; onClick?: () => void }) => (
  <div 
    onClick={onClick}
    className={cn(
      "bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden transition-all",
      onClick && "cursor-pointer hover:border-indigo-300 hover:shadow-md",
      className
    )}
  >
    {children}
  </div>
);

const Input = ({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input 
    className={cn(
      "w-full px-4 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all",
      className
    )}
    {...props}
  />
);

const Textarea = ({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea 
    className={cn(
      "w-full px-4 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all resize-none",
      className
    )}
    {...props}
  />
);

const Modal = ({ isOpen, onClose, title, children }: { isOpen: boolean; onClose: () => void; title: string; children: React.ReactNode }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
      >
        <div className="px-6 py-4 border-bottom border-slate-100 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-800">{title}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="p-6">
          {children}
        </div>
      </motion.div>
    </div>
  );
};

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [view, setView] = useState<'dashboard' | 'folder' | 'quiz' | 'lesson' | 'progress' | 'study-input'>('dashboard');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selectedQuiz, setSelectedQuiz] = useState<Quiz | null>(null);
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(null);
  
  // Data State
  const [folders, setFolders] = useState<Folder[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [progress, setProgress] = useState<Progress[]>([]);
  
  // UI State
  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUser(user);
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;

    const foldersQuery = query(collection(db, `users/${user.uid}/folders`), orderBy('createdAt', 'desc'));
    const quizzesQuery = query(collection(db, `users/${user.uid}/quizzes`), orderBy('createdAt', 'desc'));
    const lessonsQuery = query(collection(db, `users/${user.uid}/lessons`), orderBy('createdAt', 'desc'));
    const progressQuery = query(collection(db, `users/${user.uid}/progress`));

    const unsubFolders = onSnapshot(foldersQuery, (snapshot) => {
      setFolders(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Folder)));
    });

    const unsubQuizzes = onSnapshot(quizzesQuery, (snapshot) => {
      setQuizzes(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Quiz)));
    });

    const unsubLessons = onSnapshot(lessonsQuery, (snapshot) => {
      setLessons(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Lesson)));
    });

    const unsubProgress = onSnapshot(progressQuery, (snapshot) => {
      setProgress(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Progress)));
    });

    return () => {
      unsubFolders();
      unsubQuizzes();
      unsubLessons();
      unsubProgress();
    };
  }, [user]);

  const handleLogin = async () => {
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Login error:", error);
    }
  };

  const handleLogout = () => signOut(auth);

  const createFolder = async () => {
    if (!user || !newFolderName.trim()) return;
    setIsLoading(true);
    try {
      await addDoc(collection(db, `users/${user.uid}/folders`), {
        name: newFolderName,
        parentId: selectedFolderId,
        userId: user.uid,
        createdAt: serverTimestamp()
      });
      setNewFolderName('');
      setIsFolderModalOpen(false);
    } catch (error) {
      console.error("Error creating folder:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const deleteFolder = async (id: string) => {
    if (!user) return;
    if (confirm("Tem certeza que deseja excluir esta pasta? Todos os itens dentro dela serão mantidos, mas a pasta será removida.")) {
      await deleteDoc(doc(db, `users/${user.uid}/folders`, id));
    }
  };

  const deleteQuiz = async (id: string) => {
    if (!user) return;
    if (confirm("Deseja excluir este quiz?")) {
      await deleteDoc(doc(db, `users/${user.uid}/quizzes`, id));
    }
  };

  const deleteLesson = async (id: string) => {
    if (!user) return;
    if (confirm("Deseja excluir esta aula?")) {
      await deleteDoc(doc(db, `users/${user.uid}/lessons`, id));
    }
  };

  const currentFolders = useMemo(() => {
    return folders.filter(f => f.parentId === selectedFolderId);
  }, [folders, selectedFolderId]);

  const currentQuizzes = useMemo(() => {
    return quizzes.filter(q => q.folderId === selectedFolderId);
  }, [quizzes, selectedFolderId]);

  const currentLessons = useMemo(() => {
    return lessons.filter(l => l.folderId === selectedFolderId);
  }, [lessons, selectedFolderId]);

  const breadcrumbs = useMemo(() => {
    const crumbs = [];
    let currentId = selectedFolderId;
    while (currentId) {
      const folder = folders.find(f => f.id === currentId);
      if (folder) {
        crumbs.unshift(folder);
        currentId = folder.parentId;
      } else {
        break;
      }
    }
    return crumbs;
  }, [folders, selectedFolderId]);

  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="h-12 w-12 text-indigo-600 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full"
        >
          <div className="bg-indigo-600 w-20 h-20 rounded-3xl flex items-center justify-center mx-auto mb-8 shadow-xl shadow-indigo-200">
            <Brain className="h-10 w-10 text-white" />
          </div>
          <h1 className="text-4xl font-bold text-slate-900 mb-4 tracking-tight">DIA D</h1>
          <p className="text-lg text-slate-600 mb-10">
            O seu app de revisão inteligente. Teste seus conhecimentos e aprenda o que realmente importa.
          </p>
          <Button 
            size="lg" 
            className="w-full flex items-center gap-3 py-4 text-lg"
            onClick={handleLogin}
          >
            <User className="h-5 w-5" />
            Entrar com Google
          </Button>
          <p className="mt-8 text-sm text-slate-400">
            Ao entrar, você concorda com nossos termos de uso.
          </p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar */}
      <aside 
        className={cn(
          "fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 transition-transform lg:translate-x-0",
          !isSidebarOpen && "-translate-x-full"
        )}
      >
        <div className="h-full flex flex-col">
          <div className="p-6 flex items-center gap-3 border-bottom border-slate-100">
            <div className="bg-indigo-600 p-2 rounded-lg">
              <Brain className="h-6 w-6 text-white" />
            </div>
            <span className="text-xl font-bold text-slate-900 tracking-tight">DIA D</span>
          </div>

          <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
            <SidebarItem 
              icon={<LayoutDashboard className="h-5 w-5" />} 
              label="Dashboard" 
              active={view === 'dashboard'} 
              onClick={() => { setView('dashboard'); setSelectedFolderId(null); }} 
            />
            <SidebarItem 
              icon={<BarChart2 className="h-5 w-5" />} 
              label="Progresso" 
              active={view === 'progress'} 
              onClick={() => setView('progress')} 
            />
            
            <div className="pt-6 pb-2 px-3">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Pastas</p>
            </div>
            
            {folders.filter(f => !f.parentId).map(folder => (
              <SidebarItem 
                key={folder.id}
                icon={<FolderIcon className="h-5 w-5" />} 
                label={folder.name} 
                active={selectedFolderId === folder.id} 
                onClick={() => { setView('folder'); setSelectedFolderId(folder.id); }} 
              />
            ))}
            
            <button 
              onClick={() => setIsFolderModalOpen(true)}
              className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all"
            >
              <FolderPlus className="h-5 w-5" />
              Nova Pasta
            </button>
          </nav>

          <div className="p-4 border-t border-slate-100">
            <div className="flex items-center gap-3 px-3 py-2 mb-2">
              <img src={user.photoURL || ''} alt="" className="h-8 w-8 rounded-full border border-slate-200" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">{user.displayName}</p>
                <p className="text-xs text-slate-500 truncate">{user.email}</p>
              </div>
            </div>
            <button 
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
            >
              <LogOut className="h-5 w-5" />
              Sair
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className={cn(
        "flex-1 transition-all",
        isSidebarOpen ? "lg:ml-64" : "ml-0"
      )}>
        {/* Header */}
        <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-slate-200 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg lg:hidden"
            >
              <Menu className="h-6 w-6" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <button 
                onClick={() => { setView('dashboard'); setSelectedFolderId(null); }}
                className="hover:text-indigo-600 transition-colors"
              >
                Dashboard
              </button>
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={crumb.id}>
                  <ChevronRight className="h-4 w-4" />
                  <button 
                    onClick={() => { setView('folder'); setSelectedFolderId(crumb.id); }}
                    className={cn(
                      "hover:text-indigo-600 transition-colors",
                      idx === breadcrumbs.length - 1 && "text-slate-900 font-medium"
                    )}
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              ))}
            </div>
          </div>
          
          <div className="flex items-center gap-3">
            <Button 
              variant="primary" 
              className="gap-2"
              onClick={() => setView('study-input')}
            >
              <Plus className="h-4 w-4" />
              Novo Estudo
            </Button>
          </div>
        </header>

        <div className="p-8 max-w-6xl mx-auto">
          <AnimatePresence mode="wait">
            {view === 'dashboard' && (
              <DashboardView 
                folders={folders.filter(f => !f.parentId)} 
                quizzes={quizzes.slice(0, 4)}
                lessons={lessons.slice(0, 4)}
                progress={progress}
                onFolderClick={(id) => { setView('folder'); setSelectedFolderId(id); }}
                onQuizClick={(q) => { setSelectedQuiz(q); setView('quiz'); }}
                onLessonClick={(l) => { setSelectedLesson(l); setView('lesson'); }}
                onNewStudy={() => setView('study-input')}
              />
            )}

            {view === 'folder' && (
              <FolderView 
                folder={folders.find(f => f.id === selectedFolderId)}
                subfolders={currentFolders}
                quizzes={currentQuizzes}
                lessons={currentLessons}
                onFolderClick={(id) => setSelectedFolderId(id)}
                onQuizClick={(q) => { setSelectedQuiz(q); setView('quiz'); }}
                onLessonClick={(l) => { setSelectedLesson(l); setView('lesson'); }}
                onDeleteFolder={deleteFolder}
                onDeleteQuiz={deleteQuiz}
                onDeleteLesson={deleteLesson}
              />
            )}

            {view === 'study-input' && (
              <StudyInputView 
                user={user} 
                folderId={selectedFolderId}
                folders={folders}
                onComplete={(quiz) => { setSelectedQuiz(quiz); setView('quiz'); }}
                onCancel={() => setView('dashboard')}
              />
            )}

            {view === 'quiz' && selectedQuiz && (
              <QuizPlayer 
                user={user}
                quiz={selectedQuiz} 
                onComplete={(lesson) => {
                  if (lesson) {
                    setSelectedLesson(lesson);
                    setView('lesson');
                  } else {
                    setView('dashboard');
                  }
                }}
                onClose={() => setView('dashboard')}
              />
            )}

            {view === 'lesson' && selectedLesson && (
              <LessonViewer 
                lesson={selectedLesson} 
                onClose={() => setView('dashboard')}
              />
            )}

            {view === 'progress' && (
              <ProgressView progress={progress} />
            )}
          </AnimatePresence>
        </div>
      </main>

      <Modal 
        isOpen={isFolderModalOpen} 
        onClose={() => setIsFolderModalOpen(false)} 
        title="Nova Pasta"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Nome da Pasta</label>
            <Input 
              placeholder="Ex: Matemática, História..." 
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setIsFolderModalOpen(false)}>Cancelar</Button>
            <Button variant="primary" onClick={createFolder} isLoading={isLoading}>Criar Pasta</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// --- Sub-Views ---

function SidebarItem({ icon, label, active, onClick }: { icon: React.ReactNode; label: string; active: boolean; onClick: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-all",
        active 
          ? "bg-indigo-50 text-indigo-600" 
          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      )}
    >
      {icon}
      <span className="truncate">{label}</span>
      {active && <motion.div layoutId="sidebar-active" className="ml-auto w-1.5 h-1.5 rounded-full bg-indigo-600" />}
    </button>
  );
}

function DashboardView({ folders, quizzes, lessons, progress, onFolderClick, onQuizClick, onLessonClick, onNewStudy }: any) {
  const needsReview = progress.filter((p: any) => p.needsReview);

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="space-y-10"
    >
      <section>
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Bem-vindo de volta!</h2>
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Clock className="h-4 w-4" />
            <span>Última revisão: Hoje, 10:30</span>
          </div>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="p-6 bg-gradient-to-br from-indigo-600 to-indigo-700 text-white border-none">
            <div className="flex items-center justify-between mb-4">
              <div className="p-2 bg-white/20 rounded-lg">
                <Brain className="h-6 w-6" />
              </div>
              <TrendingUp className="h-5 w-5 text-indigo-200" />
            </div>
            <p className="text-indigo-100 text-sm font-medium mb-1">Domínio Geral</p>
            <h3 className="text-3xl font-bold mb-4">78%</h3>
            <div className="w-full bg-white/20 rounded-full h-1.5">
              <div className="bg-white h-full rounded-full" style={{ width: '78%' }} />
            </div>
          </Card>

          <Card className="p-6 bg-white">
            <div className="flex items-center justify-between mb-4">
              <div className="p-2 bg-amber-50 rounded-lg">
                <AlertCircle className="h-6 w-6 text-amber-500" />
              </div>
              <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-1 rounded-full">Atenção</span>
            </div>
            <p className="text-slate-500 text-sm font-medium mb-1">Precisa de Revisão</p>
            <h3 className="text-3xl font-bold text-slate-900 mb-4">{needsReview.length}</h3>
            <p className="text-xs text-slate-400">Assuntos com desempenho abaixo de 60%</p>
          </Card>

          <Card className="p-6 bg-white">
            <div className="flex items-center justify-between mb-4">
              <div className="p-2 bg-emerald-50 rounded-lg">
                <Award className="h-6 w-6 text-emerald-500" />
              </div>
              <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-full">Meta</span>
            </div>
            <p className="text-slate-500 text-sm font-medium mb-1">Quizzes Concluídos</p>
            <h3 className="text-3xl font-bold text-slate-900 mb-4">{quizzes.length}</h3>
            <p className="text-xs text-slate-400">Você está no caminho certo!</p>
          </Card>
        </div>
      </section>

      <section>
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-xl font-bold text-slate-900">Suas Pastas</h3>
          <Button variant="ghost" size="sm" className="text-indigo-600">Ver todas</Button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {folders.map((folder: Folder) => (
            <Card 
              key={folder.id} 
              onClick={() => onFolderClick(folder.id)}
              className="p-4 flex flex-col items-center text-center group"
            >
              <div className="p-3 bg-indigo-50 rounded-2xl mb-3 group-hover:bg-indigo-100 transition-colors">
                <FolderIcon className="h-8 w-8 text-indigo-600" />
              </div>
              <p className="text-sm font-semibold text-slate-800 truncate w-full">{folder.name}</p>
            </Card>
          ))}
          <button 
            onClick={onNewStudy}
            className="p-4 rounded-xl border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-slate-400 hover:border-indigo-300 hover:text-indigo-500 transition-all"
          >
            <Plus className="h-8 w-8 mb-2" />
            <span className="text-sm font-medium">Novo Estudo</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
        <section>
          <h3 className="text-xl font-bold text-slate-900 mb-6">Recentes</h3>
          <div className="space-y-4">
            {quizzes.length === 0 && lessons.length === 0 && (
              <div className="text-center py-10 bg-white rounded-xl border border-slate-100">
                <p className="text-slate-400 text-sm">Nenhum item recente.</p>
              </div>
            )}
            {quizzes.map((quiz: Quiz) => (
              <Card key={quiz.id} onClick={() => onQuizClick(quiz)} className="p-4 flex items-center gap-4">
                <div className="p-2 bg-indigo-50 rounded-lg">
                  <HelpCircle className="h-5 w-5 text-indigo-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">{quiz.title}</p>
                  <p className="text-xs text-slate-500">Quiz • {format(quiz.createdAt?.toDate() || new Date(), 'dd MMM', { locale: ptBR })}</p>
                </div>
                {quiz.score !== undefined && (
                  <div className={cn(
                    "px-2 py-1 rounded-full text-xs font-bold",
                    quiz.score >= 70 ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"
                  )}>
                    {quiz.score}%
                  </div>
                )}
              </Card>
            ))}
            {lessons.map((lesson: Lesson) => (
              <Card key={lesson.id} onClick={() => onLessonClick(lesson)} className="p-4 flex items-center gap-4">
                <div className="p-2 bg-amber-50 rounded-lg">
                  <BookOpen className="h-5 w-5 text-amber-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">{lesson.title}</p>
                  <p className="text-xs text-slate-500">Aula • {format(lesson.createdAt?.toDate() || new Date(), 'dd MMM', { locale: ptBR })}</p>
                </div>
                <ChevronRight className="h-4 w-4 text-slate-300" />
              </Card>
            ))}
          </div>
        </section>

        <section>
          <h3 className="text-xl font-bold text-slate-900 mb-6">Foco de Estudo</h3>
          <div className="space-y-4">
            {needsReview.length === 0 ? (
              <div className="bg-emerald-50 p-6 rounded-xl border border-emerald-100 flex items-center gap-4">
                <div className="bg-emerald-100 p-3 rounded-full">
                  <CheckCircle className="h-6 w-6 text-emerald-600" />
                </div>
                <div>
                  <p className="font-bold text-emerald-900">Tudo em dia!</p>
                  <p className="text-sm text-emerald-700">Você não tem assuntos críticos para revisar no momento.</p>
                </div>
              </div>
            ) : (
              needsReview.map((p: any) => (
                <div key={p.id} className="bg-white p-4 rounded-xl border border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="bg-rose-50 p-2 rounded-lg">
                      <AlertCircle className="h-5 w-5 text-rose-500" />
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900">{p.subject}</p>
                      <p className="text-xs text-slate-500">Domínio: {p.masteryLevel}%</p>
                    </div>
                  </div>
                  <Button variant="outline" size="sm">Revisar Agora</Button>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </motion.div>
  );
}

function FolderView({ folder, subfolders, quizzes, lessons, onFolderClick, onQuizClick, onLessonClick, onDeleteFolder, onDeleteQuiz, onDeleteLesson }: any) {
  return (
    <motion.div 
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-8"
    >
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold text-slate-900">{folder?.name || 'Pasta'}</h2>
          <p className="text-slate-500">Organize seus estudos e revisões.</p>
        </div>
        {folder && (
          <Button variant="ghost" className="text-rose-500" onClick={() => onDeleteFolder(folder.id)}>
            <Trash2 className="h-5 w-5" />
          </Button>
        )}
      </div>

      {subfolders.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">Subpastas</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {subfolders.map((f: Folder) => (
              <Card key={f.id} onClick={() => onFolderClick(f.id)} className="p-4 flex flex-col items-center text-center group">
                <div className="p-3 bg-indigo-50 rounded-2xl mb-3 group-hover:bg-indigo-100 transition-colors">
                  <FolderIcon className="h-8 w-8 text-indigo-600" />
                </div>
                <p className="text-sm font-semibold text-slate-800 truncate w-full">{f.name}</p>
              </Card>
            ))}
          </div>
        </section>
      )}

      <section>
        <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">Materiais</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {quizzes.length === 0 && lessons.length === 0 && (
            <div className="col-span-full text-center py-20 bg-white rounded-2xl border-2 border-dashed border-slate-200">
              <FileText className="h-12 w-12 text-slate-300 mx-auto mb-4" />
              <p className="text-slate-500">Nenhum material nesta pasta ainda.</p>
              <p className="text-sm text-slate-400">Comece um novo estudo para gerar quizzes e aulas.</p>
            </div>
          )}
          {quizzes.map((quiz: Quiz) => (
            <Card key={quiz.id} className="p-5 flex items-center gap-4 group">
              <div className="p-3 bg-indigo-50 rounded-xl group-hover:bg-indigo-100 transition-colors" onClick={() => onQuizClick(quiz)}>
                <HelpCircle className="h-6 w-6 text-indigo-600" />
              </div>
              <div className="flex-1 min-w-0 cursor-pointer" onClick={() => onQuizClick(quiz)}>
                <p className="font-bold text-slate-900 truncate">{quiz.title}</p>
                <p className="text-xs text-slate-500">Quiz • {quiz.questions.length} questões</p>
              </div>
              <div className="flex items-center gap-3">
                {quiz.score !== undefined && (
                  <div className={cn(
                    "px-2 py-1 rounded-full text-xs font-bold",
                    quiz.score >= 70 ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"
                  )}>
                    {quiz.score}%
                  </div>
                )}
                <button onClick={() => onDeleteQuiz(quiz.id)} className="p-2 text-slate-300 hover:text-rose-500 transition-colors">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </Card>
          ))}
          {lessons.map((lesson: Lesson) => (
            <Card key={lesson.id} className="p-5 flex items-center gap-4 group">
              <div className="p-3 bg-amber-50 rounded-xl group-hover:bg-amber-100 transition-colors" onClick={() => onLessonClick(lesson)}>
                <BookOpen className="h-6 w-6 text-amber-600" />
              </div>
              <div className="flex-1 min-w-0 cursor-pointer" onClick={() => onLessonClick(lesson)}>
                <p className="font-bold text-slate-900 truncate">{lesson.title}</p>
                <p className="text-xs text-slate-500">Aula Gerada</p>
              </div>
              <button onClick={() => onDeleteLesson(lesson.id)} className="p-2 text-slate-300 hover:text-rose-500 transition-colors">
                <Trash2 className="h-4 w-4" />
              </button>
            </Card>
          ))}
        </div>
      </section>
    </motion.div>
  );
}

function StudyInputView({ user, folderId, folders, onComplete, onCancel }: any) {
  const [content, setContent] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [selectedFolder, setSelectedFolder] = useState(folderId || '');
  const [questionCount, setQuestionCount] = useState(10);

  const handleSubmit = async () => {
    if (!content.trim()) return;
    setIsLoading(true);
    try {
      const quizData = await generateQuiz(content, questionCount);
      const docRef = await addDoc(collection(db, `users/${user.uid}/quizzes`), {
        ...quizData,
        content,
        folderId: selectedFolder || null,
        userId: user.uid,
        createdAt: serverTimestamp()
      });
      onComplete({ id: docRef.id, ...quizData, content, folderId: selectedFolder || null, userId: user.uid });
    } catch (error) {
      console.error("Error generating quiz:", error);
      alert("Erro ao gerar quiz. Tente novamente.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      className="max-w-2xl mx-auto"
    >
      <div className="text-center mb-10">
        <div className="bg-indigo-100 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-6">
          <Brain className="h-8 w-8 text-indigo-600" />
        </div>
        <h2 className="text-3xl font-bold text-slate-900 mb-2">O que você estudou?</h2>
        <p className="text-slate-500">Descreva o assunto ou cole seu resumo abaixo. A IA criará um quiz personalizado para você.</p>
      </div>

      <Card className="p-8">
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">Salvar em qual pasta?</label>
              <select 
                value={selectedFolder}
                onChange={(e) => setSelectedFolder(e.target.value)}
                className="w-full px-4 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all bg-white"
              >
                <option value="">Raiz (Sem pasta)</option>
                {folders.map((f: Folder) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">Número de Questões</label>
              <select 
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="w-full px-4 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all bg-white"
              >
                {[5, 10, 15, 20, 25, 30, 40, 50].map(num => (
                  <option key={num} value={num}>{num} questões</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">Conteúdo do Estudo</label>
            <Textarea 
              placeholder="Ex: Revolução Francesa, Leis de Newton, Funções em JavaScript..." 
              rows={8}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="text-lg"
            />
            <p className="mt-2 text-xs text-slate-400">Quanto mais detalhes você fornecer, melhor será o quiz.</p>
          </div>

          <div className="flex gap-4">
            <Button variant="ghost" className="flex-1" onClick={onCancel}>Cancelar</Button>
            <Button 
              variant="primary" 
              className="flex-1 py-4 text-lg" 
              onClick={handleSubmit}
              isLoading={isLoading}
              disabled={!content.trim()}
            >
              Gerar Quiz de Revisão
            </Button>
          </div>
        </div>
      </Card>
    </motion.div>
  );
}

function QuizPlayer({ user, quiz, onComplete, onClose }: any) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [userAnswers, setUserAnswers] = useState<string[]>([]);
  const [showResult, setShowResult] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<any>(null);

  const handleAnswer = (answer: string) => {
    setUserAnswers(prev => {
      const newAnswers = [...prev];
      newAnswers[currentIdx] = answer;
      return newAnswers;
    });
  };

  const nextQuestion = () => {
    if (currentIdx < quiz.questions.length - 1) {
      setCurrentIdx(currentIdx + 1);
    } else {
      finishQuiz(userAnswers);
    }
  };

  const finishQuiz = async (finalAnswers: any[]) => {
    setIsAnalyzing(true);
    setShowResult(true);
    
    const correctCount = finalAnswers.reduce((acc, ans, idx) => {
      const q = quiz.questions[idx];
      if (q.type === 'short-answer') {
        const keywords = q.correctAnswer.split(',').map(k => k.trim().toLowerCase());
        const userAnswer = (ans || '').toLowerCase();
        const matches = keywords.every(k => userAnswer.includes(k));
        return matches ? acc + 1 : acc;
      }
      return ans === q.correctAnswer ? acc + 1 : acc;
    }, 0);
    const score = Math.round((correctCount / quiz.questions.length) * 100);

    try {
      // Analyze performance
      const analysisData = await analyzeDifficulty(quiz, finalAnswers);
      setAnalysis(analysisData);

      // Update Quiz in Firestore
      await updateDoc(doc(db, `users/${user.uid}/quizzes`, quiz.id), {
        score,
        difficulty: analysisData.difficultyLevel
      });

      // Update Progress
      const progressQuery = query(collection(db, `users/${user.uid}/progress`), where('subject', '==', quiz.title));
      const progressSnap = await getDocs(progressQuery);
      
      if (progressSnap.empty) {
        await addDoc(collection(db, `users/${user.uid}/progress`), {
          subject: quiz.title,
          masteryLevel: score,
          lastScore: score,
          attempts: 1,
          needsReview: analysisData.needsLesson,
          userId: user.uid
        });
      } else {
        const pDoc = progressSnap.docs[0];
        const pData = pDoc.data();
        const newMastery = Math.round((pData.masteryLevel + score) / 2);
        await updateDoc(doc(db, `users/${user.uid}/progress`, pDoc.id), {
          masteryLevel: newMastery,
          lastScore: score,
          attempts: pData.attempts + 1,
          needsReview: analysisData.needsLesson
        });
      }

      // Generate Lesson if needed
      if (analysisData.needsLesson) {
        await handleGenerateLesson(analysisData.summary);
      }
    } catch (error) {
      console.error("Error analyzing quiz:", error);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleGenerateLesson = async (summary: string) => {
    setIsAnalyzing(true);
    try {
      const lessonContent = await generateLesson(quiz.content, summary);
      const lessonDoc = await addDoc(collection(db, `users/${user.uid}/lessons`), {
        title: `Reforço: ${quiz.title}`,
        content: lessonContent,
        folderId: quiz.folderId,
        userId: user.uid,
        createdAt: serverTimestamp()
      });
      setAnalysis((prev: any) => ({ 
        ...prev, 
        lessonId: lessonDoc.id, 
        lessonContent,
        needsLesson: true // Ensure UI shows the button
      }));
    } catch (error) {
      console.error("Error generating lesson:", error);
      alert("Erro ao gerar aula. Tente novamente.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const currentQuestion = quiz.questions[currentIdx];

  if (showResult) {
    const correctCount = userAnswers.reduce((acc, ans, idx) => {
      const q = quiz.questions[idx];
      if (q.type === 'short-answer') {
        const keywords = q.correctAnswer.split(',').map(k => k.trim().toLowerCase());
        const userAnswer = (ans || '').toLowerCase();
        const matches = keywords.every(k => userAnswer.includes(k));
        return matches ? acc + 1 : acc;
      }
      return ans === q.correctAnswer ? acc + 1 : acc;
    }, 0);
    const score = Math.round((correctCount / quiz.questions.length) * 100);

    return (
      <motion.div 
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="max-w-2xl mx-auto text-center"
      >
        <div id="quiz-result-card">
          <Card className="p-10">
            <div className={cn(
            "w-24 h-24 rounded-full flex items-center justify-center mx-auto mb-6 border-4",
            score >= 70 ? "border-emerald-100 bg-emerald-50 text-emerald-600" : "border-amber-100 bg-amber-50 text-amber-600"
          )}>
            <span className="text-3xl font-bold">{score}%</span>
          </div>
          
          <h2 className="text-3xl font-bold text-slate-900 mb-2">Resultado da Revisão</h2>
          <p className="text-slate-500 mb-8">Você acertou {correctCount} de {quiz.questions.length} questões.</p>

          <div className="flex justify-center mb-8">
            <Button 
              variant="outline" 
              className="gap-2"
              onClick={async () => {
                const element = document.getElementById('quiz-result-card');
                if (!element) return;
                const canvas = await html2canvas(element, { 
                  scale: 2,
                  logging: false,
                  useCORS: true,
                  onclone: (clonedDoc) => {
                    const styleSheets = Array.from(clonedDoc.styleSheets);
                    styleSheets.forEach(sheet => {
                      try {
                        for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
                          if (sheet.cssRules[i].cssText.includes('oklch')) {
                            sheet.deleteRule(i);
                          }
                        }
                      } catch (e) {
                        // Ignore cross-origin errors
                      }
                    });
                  }
                });
                const imgData = canvas.toDataURL('image/png');
                const pdf = new jsPDF('p', 'mm', 'a4');
                const pdfWidth = pdf.internal.pageSize.getWidth();
                const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
                pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
                pdf.save(`Resultado_${quiz.title.replace(/\s+/g, '_')}.pdf`);
              }}
            >
              <Download className="h-4 w-4" />
              Salvar Resultado em PDF
            </Button>
          </div>

          {isAnalyzing ? (
            <div className="flex flex-col items-center gap-4 py-6">
              <Loader2 className="h-8 w-8 text-indigo-600 animate-spin" />
              <p className="text-sm font-medium text-slate-600">A IA está analisando seu desempenho...</p>
            </div>
          ) : analysis && (
            <div className="space-y-6 text-left mb-10">
              <div className={cn(
                "p-4 rounded-xl border",
                analysis.difficultyLevel === 'easy' ? "bg-emerald-50 border-emerald-100" : 
                analysis.difficultyLevel === 'medium' ? "bg-amber-50 border-amber-100" : "bg-rose-50 border-rose-100"
              )}>
                <div className="flex items-center gap-3 mb-2">
                  {analysis.difficultyLevel === 'easy' ? <CheckCircle className="h-5 w-5 text-emerald-600" /> : 
                   analysis.difficultyLevel === 'medium' ? <AlertCircle className="h-5 w-5 text-amber-600" /> : <XCircle className="h-5 w-5 text-rose-600" />}
                  <p className="font-bold text-slate-900">
                    Nível de Dificuldade: {analysis.difficultyLevel === 'easy' ? 'Fácil' : analysis.difficultyLevel === 'medium' ? 'Médio' : 'Difícil'}
                  </p>
                </div>
                <p className="text-sm text-slate-700">{analysis.summary}</p>
              </div>

              {analysis.needsLesson ? (
                <div className="bg-indigo-50 p-6 rounded-xl border border-indigo-100">
                  <div className="flex items-center gap-3 mb-4">
                    <Brain className="h-6 w-6 text-indigo-600" />
                    <p className="font-bold text-indigo-900">Identificamos lacunas no aprendizado!</p>
                  </div>
                  <p className="text-sm text-indigo-700 mb-6">
                    Com base nos seus erros, a IA gerou um "Aulão" personalizado para você revisar os conceitos que ainda não domina.
                  </p>
                  <Button 
                    variant="primary" 
                    className="w-full"
                    onClick={() => onComplete({ id: analysis.lessonId, title: `Reforço: ${quiz.title}`, content: analysis.lessonContent })}
                  >
                    Ver Aulão Personalizado
                  </Button>
                </div>
              ) : (
                <div className="bg-slate-50 p-6 rounded-xl border border-slate-100">
                  <p className="text-sm text-slate-600 mb-4">
                    Seu desempenho foi bom! Mas se quiser reforçar o conteúdo mesmo assim, você pode gerar um aulão agora.
                  </p>
                  <Button 
                    variant="outline" 
                    className="w-full"
                    onClick={() => handleGenerateLesson("Reforço geral do conteúdo.")}
                    isLoading={isAnalyzing}
                  >
                    Gerar Aulão de Reforço
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="flex gap-4">
            <Button variant="outline" className="flex-1" onClick={onClose}>Voltar ao Dashboard</Button>
            <Button variant="primary" className="flex-1" onClick={onClose}>Concluir</Button>
          </div>
        </Card>
      </div>
    </motion.div>
    );
  }

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-3xl mx-auto"
    >
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{quiz.title}</h2>
          <p className="text-sm text-slate-500">Questão {currentIdx + 1} de {quiz.questions.length}</p>
        </div>
        <div className="flex items-center gap-3">
          <Button 
            variant="ghost" 
            size="sm"
            className="text-slate-500 gap-2"
            onClick={() => {
              const pdf = new jsPDF();
              pdf.setFontSize(20);
              pdf.text(quiz.title, 20, 20);
              pdf.setFontSize(12);
              let y = 35;
              quiz.questions.forEach((q: any, i: number) => {
                if (y > 270) { pdf.addPage(); y = 20; }
                pdf.setFont("helvetica", "bold");
                pdf.text(`${i + 1}. ${q.question}`, 20, y);
                y += 7;
                pdf.setFont("helvetica", "normal");
                if (q.options) {
                  q.options.forEach((opt: string) => {
                    if (y > 270) { pdf.addPage(); y = 20; }
                    pdf.text(`[ ] ${opt}`, 25, y);
                    y += 6;
                  });
                } else {
                  y += 15; // Space for answer
                }
                y += 10;
              });
              pdf.save(`Quiz_${quiz.title.replace(/\s+/g, '_')}.pdf`);
            }}
          >
            <Download className="h-4 w-4" />
            Baixar Quiz
          </Button>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600">
            <CloseIcon className="h-6 w-6" />
          </button>
        </div>
      </div>

      <div className="w-full bg-slate-200 h-2 rounded-full mb-10">
        <motion.div 
          className="bg-indigo-600 h-full rounded-full"
          initial={{ width: 0 }}
          animate={{ width: `${((currentIdx + 1) / quiz.questions.length) * 100}%` }}
        />
      </div>

      <Card className="p-8 mb-8">
        <h3 className="text-2xl font-bold text-slate-900 mb-8">{currentQuestion.question}</h3>
        
        <div className="space-y-4">
          {(currentQuestion.type === 'multiple-choice' || currentQuestion.type === 'true-false') ? (
            (currentQuestion.options || []).map((option: string, idx: number) => (
              <button
                key={idx}
                onClick={() => handleAnswer(option)}
                className={cn(
                  "w-full p-4 text-left rounded-xl border-2 transition-all flex items-center justify-between group cursor-pointer",
                  userAnswers[currentIdx] === option 
                    ? "border-indigo-600 bg-indigo-50 text-indigo-700 shadow-sm" 
                    : "border-slate-100 hover:border-indigo-200 hover:bg-slate-50 text-slate-600"
                )}
              >
                <span className="font-medium">{option}</span>
                <div className={cn(
                  "w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all",
                  userAnswers[currentIdx] === option 
                    ? "border-indigo-600 bg-indigo-600" 
                    : "border-slate-200 group-hover:border-slate-300"
                )}>
                  {userAnswers[currentIdx] === option && <Check className="h-4 w-4 text-white" />}
                </div>
              </button>
            ))
          ) : (
            <div className="space-y-6">
              <textarea
                className="w-full p-4 rounded-xl border-2 border-slate-100 focus:border-indigo-600 focus:ring-0 transition-all min-h-[120px] outline-none"
                placeholder={currentQuestion.type === 'fill-in-the-blanks' ? "Preencha a lacuna..." : "Sua resposta..."}
                value={userAnswers[currentIdx] || ''}
                onChange={(e) => handleAnswer(e.target.value)}
              />
              <Button 
                variant="primary" 
                className="w-full"
                onClick={() => nextQuestion()}
                disabled={!userAnswers[currentIdx]}
              >
                {currentIdx < quiz.questions.length - 1 ? 'Próxima Questão' : 'Finalizar Quiz'}
              </Button>
            </div>
          )}
        </div>
      </Card>

      <div className="flex justify-between items-center">
        <Button 
          variant="ghost" 
          disabled={currentIdx === 0}
          onClick={() => setCurrentIdx(currentIdx - 1)}
        >
          Anterior
        </Button>
        <Button 
          variant="primary" 
          size="lg"
          disabled={!userAnswers[currentIdx]}
          onClick={() => nextQuestion()}
          className="px-10"
        >
          {currentIdx === quiz.questions.length - 1 ? 'Finalizar' : 'Próxima'}
        </Button>
      </div>
    </motion.div>
  );
}

function LessonViewer({ lesson, onClose }: any) {
  const lessonRef = useRef<HTMLDivElement>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  const downloadPDF = async () => {
    if (!lessonRef.current) return;
    setIsDownloading(true);
    try {
      const canvas = await html2canvas(lessonRef.current, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        onclone: (clonedDoc) => {
          const styleSheets = Array.from(clonedDoc.styleSheets);
          styleSheets.forEach(sheet => {
            try {
              for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
                if (sheet.cssRules[i].cssText.includes('oklch')) {
                  sheet.deleteRule(i);
                }
              }
            } catch (e) {
              // Ignore cross-origin errors
            }
          });
        }
      });
      
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      const imgWidth = canvas.width;
      const imgHeight = canvas.height;
      const ratio = Math.min(pdfWidth / imgWidth, pdfHeight / imgHeight);
      const imgX = (pdfWidth - imgWidth * ratio) / 2;
      const imgY = 10; // Margin top

      pdf.addImage(imgData, 'PNG', imgX, imgY, imgWidth * ratio, imgHeight * ratio);
      pdf.save(`${lesson.title.replace(/\s+/g, '_')}.pdf`);
    } catch (error) {
      console.error("Error generating PDF:", error);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-4xl mx-auto"
    >
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-2 bg-amber-50 rounded-lg">
            <BookOpen className="h-6 w-6 text-amber-600" />
          </div>
          <p className="text-sm font-medium text-slate-500 uppercase tracking-wider">Aula Gerada</p>
        </div>
        <div className="flex items-center gap-3">
          <Button 
            variant="outline" 
            className="gap-2"
            onClick={downloadPDF}
            isLoading={isDownloading}
          >
            <Download className="h-4 w-4" />
            PDF
          </Button>
          <Button variant="outline" onClick={onClose}>Fechar</Button>
        </div>
      </div>

      <Card className="p-10 prose prose-indigo max-w-none">
        <div className="markdown-body" ref={lessonRef}>
          <h1 className="text-3xl font-bold mb-6">{lesson.title}</h1>
          <ReactMarkdown>{lesson.content}</ReactMarkdown>
        </div>
      </Card>

      <div className="mt-10 text-center">
        <p className="text-slate-500 mb-6">Esperamos que esta aula tenha ajudado a esclarecer suas dúvidas!</p>
        <Button variant="primary" size="lg" onClick={onClose}>Voltar ao Dashboard</Button>
      </div>
    </motion.div>
  );
}

function ProgressView({ progress }: any) {
  const progressRef = useRef<HTMLDivElement>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  const downloadPDF = async () => {
    if (!progressRef.current) return;
    setIsDownloading(true);
    try {
      const canvas = await html2canvas(progressRef.current, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#f8fafc',
        onclone: (clonedDoc) => {
          const styleSheets = Array.from(clonedDoc.styleSheets);
          styleSheets.forEach(sheet => {
            try {
              for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
                if (sheet.cssRules[i].cssText.includes('oklch')) {
                  sheet.deleteRule(i);
                }
              }
            } catch (e) {
              // Ignore cross-origin errors
            }
          });
        }
      });
      
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`Progresso_Estudos.pdf`);
    } catch (error) {
      console.error("Error generating PDF:", error);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-8"
    >
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold text-slate-900">Seu Progresso</h2>
          <p className="text-slate-500">Acompanhe seu desempenho por matéria.</p>
        </div>
        <Button 
          variant="outline" 
          className="gap-2"
          onClick={downloadPDF}
          isLoading={isDownloading}
        >
          <Download className="h-4 w-4" />
          Exportar Relatório PDF
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" ref={progressRef}>
        {progress.length === 0 ? (
          <div className="col-span-full text-center py-20 bg-white rounded-2xl border-2 border-dashed border-slate-200">
            <BarChart2 className="h-12 w-12 text-slate-300 mx-auto mb-4" />
            <p className="text-slate-500">Nenhum dado de progresso ainda.</p>
            <p className="text-sm text-slate-400">Complete quizzes para ver suas estatísticas aqui.</p>
          </div>
        ) : progress.map((p: Progress) => (
          <Card key={p.id} className="p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-900 truncate">{p.subject}</h3>
              {p.needsReview && (
                <span className="flex items-center gap-1 text-[10px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full uppercase tracking-wider">
                  <AlertCircle className="h-3 w-3" />
                  Revisar
                </span>
              )}
            </div>
            
            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-500 font-medium">Domínio</span>
                  <span className="text-slate-900 font-bold">{p.masteryLevel}%</span>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                  <motion.div 
                    className={cn(
                      "h-full rounded-full",
                      p.masteryLevel >= 70 ? "bg-emerald-500" : p.masteryLevel >= 40 ? "bg-amber-500" : "bg-rose-500"
                    )}
                    initial={{ width: 0 }}
                    animate={{ width: `${p.masteryLevel}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-2">
                <div className="bg-slate-50 p-2 rounded-lg text-center">
                  <p className="text-[10px] text-slate-400 uppercase font-bold tracking-tight">Última Nota</p>
                  <p className="text-lg font-bold text-slate-800">{p.lastScore}%</p>
                </div>
                <div className="bg-slate-50 p-2 rounded-lg text-center">
                  <p className="text-[10px] text-slate-400 uppercase font-bold tracking-tight">Tentativas</p>
                  <p className="text-lg font-bold text-slate-800">{p.attempts}</p>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </motion.div>
  );
}
