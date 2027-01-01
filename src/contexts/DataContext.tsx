import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import type { ReadingDates } from '../lib/readingPeriod';
import { Book } from '../types';
import { saveBookChange } from '../lib/bookMutations';
import { INITIAL_USER_BOOKS } from '../lib/mockData';
import { useAuth } from './AuthContext';
import { db } from '../lib/firebase';
import {
  collection,
  doc,
  onSnapshot,
  getDocs,
  writeBatch
} from 'firebase/firestore';

interface DataContextType {
  books: Book[];
  isLoading: boolean;
  addBook: (bookData: Partial<Book>) => Promise<void>;
  updateBook: (id: string, updates: Partial<Book>, expectedPeriod?: ReadingDates) => Promise<void>;
  deleteBook: (id: string, expectedPeriod?: ReadingDates) => Promise<void>;
  restoreBook: (id: string) => Promise<void>;
  permanentlyDeleteBook: (id: string) => Promise<void>;
  setCurrentBook: (id: string) => Promise<void>;
  getTrashBooks: () => Book[];
  getActiveBooks: () => Book[];
  resetToDefaultBooks: () => Promise<void>;

}

const DataContext = createContext<DataContextType | undefined>(undefined);

export function DataProvider({ children }: { children: ReactNode }) {
  const { spaceId, isAuthenticated } = useAuth();
  const [books, setBooks] = useState<Book[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!isAuthenticated || !spaceId) {
      setBooks([]);
      setIsLoading(false);
      return;
    }

    setBooks([]);
    setIsLoading(true);
    const booksColRef = collection(db, 'spaces', spaceId, 'books');

    // Subscribe to real-time updates from Firestore
    const unsubscribe = onSnapshot(
      booksColRef,
      (snapshot) => {
        const loadedBooks: Book[] = [];
        snapshot.forEach((docSnap) => {
          loadedBooks.push({ ...docSnap.data(), id: docSnap.id } as Book);
        });
        loadedBooks.sort((a, b) => {
          if (a.status === 'reading' && b.status !== 'reading') return -1;
          if (b.status === 'reading' && a.status !== 'reading') return 1;
          return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        });
        setBooks(loadedBooks);
        setIsLoading(false);
      },
      (error) => {
        console.error("Firestore books listener error:", error);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [spaceId, isAuthenticated]);

  // Keep the snapshot from the render that initiated the change, even if the listener updates.
  const expectedCurrent = books.find(book => !book.deletedAt && book.status === 'reading') ?? null;

  const addBook = async (bookData: Partial<Book>) => {
    const bookId = 'book_' + crypto.randomUUID();
    const newBook: Book = {
      id: bookId,
      spaceId: spaceId || 'default_space',
      title: bookData.title || '',
      author: bookData.author || '',
      status: bookData.status || 'planned',
      createdAt: new Date().toISOString(),
      ...bookData
    };

    if (spaceId) {
      await saveBookChange(spaceId, bookId, { kind: 'create', book: newBook, expectedCurrent });
    } else {
      setBooks(prev => [newBook, ...prev.map(book => newBook.status === 'reading' && book.status === 'reading' ? { ...book, status: 'planned' as const } : book)]);
    }
  };

  const updateBook = async (id: string, updates: Partial<Book>, expectedPeriod?: ReadingDates) => {
    if (spaceId) await saveBookChange(spaceId, id, { kind: 'update', updates, expectedPeriod, expectedCurrent });
    else setBooks(prev => prev.map(book => {
      if (book.id === id) return { ...book, ...updates, ...(updates.status && updates.status !== 'completed' ? { completedAt: undefined } : {}),
        ...(updates.status && updates.status !== 'reading' ? { targetAt: undefined } : {}) };
      return updates.status === 'reading' && book.status === 'reading' ? { ...book, status: 'planned', completedAt: undefined, targetAt: undefined } : book;
    }));
  };

  const deleteBook = async (id: string, expectedPeriod?: ReadingDates) =>
    updateBook(id, { deletedAt: new Date().toISOString() }, expectedPeriod);

  const restoreBook = async (id: string) => {
    if (spaceId) await saveBookChange(spaceId, id, { kind: 'restore' });
    else setBooks(prev => prev.map(book => book.id === id ? { ...book, deletedAt: undefined, status: book.status === 'reading' ? 'planned' : book.status } : book));
  };

  const permanentlyDeleteBook = async (id: string) => {
    if (spaceId) await saveBookChange(spaceId, id, { kind: 'remove' });
    else setBooks(prev => prev.filter(book => book.id !== id));
  };

  const setCurrentBook = async (id: string) => updateBook(id, { status: 'reading' }, books.find(book => book.id === id));

  const resetToDefaultBooks = async () => {
    if (spaceId) {
      try {
        const snapshot = await getDocs(collection(db, 'spaces', spaceId, 'books'));
        const batch = writeBatch(db);
        snapshot.forEach((d) => batch.delete(d.ref));
        INITIAL_USER_BOOKS.forEach((b) => {
          const cleanBook = Object.fromEntries(
            Object.entries({ ...b, spaceId }).filter(([_, v]) => v !== undefined)
          );
          batch.set(doc(db, 'spaces', spaceId, 'books', b.id), cleanBook);
        });
        await batch.commit();
      } catch (err) {
        console.error("Error resetting books in Firestore:", err);
        throw err;
      }
    } else {
      setBooks(INITIAL_USER_BOOKS);
    }
  };

  const getTrashBooks = () => books.filter(b => !!b.deletedAt);
  const getActiveBooks = () => books.filter(b => !b.deletedAt);

  return (
    <DataContext.Provider
      value={{
        books,
        isLoading,
        addBook,
        updateBook,
        deleteBook,
        restoreBook,
        permanentlyDeleteBook,
        setCurrentBook,
        getTrashBooks,
        getActiveBooks,
        resetToDefaultBooks
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  const context = useContext(DataContext);
  if (context === undefined) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
}
