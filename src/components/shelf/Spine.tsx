import { useEffect, useRef, useState } from 'react';
import { auth } from '@/lib/firebase';
import { isbn13 } from '@/lib/isbn';
import { bindingFor } from '@/lib/readingShelf';
import type { Book } from '@/types';

const pending = new Map<string, Promise<Blob | null>>();
const missed = new Map<string, number>();

async function requestImage(isbn: string) {
  const user = auth.currentUser;
  if (!user) return null;
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== user.uid) return null;
  const response = await fetch('/api/spine?isbn=' + isbn, {
    headers:{Authorization:'Bearer ' + token},
    signal:AbortSignal.timeout(12000),
  });
  if (response.status === 204) {
    missed.set(isbn, Date.now() + 5 * 60_000);
    return null;
  }
  if (!response.ok || response.headers.get('content-type') !== 'image/jpeg') return null;
  return response.blob();
}

function lookup(isbn: string) {
  if ((missed.get(isbn) ?? 0) > Date.now()) return Promise.resolve(null);
  const active = pending.get(isbn);
  if (active) return active;
  const task = requestImage(isbn).catch(() => null).finally(() => pending.delete(isbn));
  pending.set(isbn,task);
  return task;
}

export function useSpineRatios() {
  const [ratios,setRatios] = useState<Record<string,number>>({});
  const measure = (id: string, ratio: number) => {
    setRatios(prev => prev[id] === ratio ? prev : {...prev,[id]:ratio});
  };
  return {ratios,measure};
}

export function Spine({book, measure}: {book:Book; measure:(id:string, ratio:number)=>void}) {
  const binding = bindingFor(book);
  const custom = /^https:\/\//i.test(book.spineImage ?? '') ? book.spineImage : undefined;
  const [failed,setFailed] = useState<string[]>([]);
  const direct = [custom,binding.spine].find(url => url && !failed.includes(url));
  const isbn = direct ? '' : isbn13(binding.isbn);
  const [remote,setRemote] = useState<{isbn:string; url:string}>();
  const holder = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!isbn || !holder.current) return;
    let active = true;
    let url: string | undefined;
    const load = async () => {
      const blob = await lookup(isbn);
      if (!active || !blob) return;
      url = URL.createObjectURL(blob);
      setRemote({isbn,url});
    };
    // A large wishlist should only request the rows near the viewport.
    if (typeof IntersectionObserver === 'undefined') {
      void load();
      return () => { active = false; if (url) URL.revokeObjectURL(url); };
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        void load();
      }
    }, {rootMargin:'300px'});
    observer.observe(holder.current.closest('button') ?? holder.current);
    return () => {
      active = false;
      observer.disconnect();
      if (url) URL.revokeObjectURL(url);
    };
  },[isbn]);

  const src = direct || (remote?.isbn === isbn ? remote.url : undefined);
  return <span ref={holder} className="shelf-spine" data-isbn={binding.isbn}>
    <strong className={book.title.length > 10 ? 'long-title' : ''}>{book.title}</strong>
    <small>{book.publisher || book.author}</small>
    {src && !failed.includes(src) && <img key={src} src={src} alt="" draggable={false}
      referrerPolicy="no-referrer" style={{opacity:0}}
      onError={() => setFailed(prev => [...prev,src])}
      onLoad={event => {
        const img = event.currentTarget;
        const ratio = img.naturalWidth / img.naturalHeight;
        if (!(ratio > 0 && ratio <= .35) || img.naturalHeight < 100) {
          setFailed(prev => [...prev,src]);
          return;
        }
        img.style.opacity = '1';
        if (src !== binding.spine) measure(book.id,Math.max(.045,ratio));
      }}/>}
  </span>;
}
