import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Execute real components with deterministic hooks and an in-memory Firebase
// boundary. No production login, database writes, network, or AI calls.
export async function uiHarness(componentPath: string, exportName = 'default') {
  const directory = await mkdtemp(join(tmpdir(), 'bookmoa-test-'));
  const output = join(directory, 'fixture.mjs');
  await build({
    stdin: { contents: `export { ${exportName} as Component } from ${JSON.stringify(resolve(componentPath))}; export * from 'ui-fixture';`, resolveDir: process.cwd() },
    outfile: output, bundle: true, platform: 'node', format: 'esm', jsx: 'automatic', logLevel: 'silent',
    plugins: [{ name: 'firebase-and-ui-fixture', setup(builder) {
      builder.onResolve({ filter: /^(ui-fixture|react(?:\/jsx-runtime)?|firebase\/(auth|firestore)|react-router-dom|lucide-react)$/ }, () => ({ path: 'fixture', namespace: 'test' }));
      builder.onResolve({ filter: /(?:lib\/firebase|^\.\/firebase|^\.\/AuthContext|^@\/contexts\/AuthContext|^@\/hooks\/useAuth|^@\/contexts\/DataContext|components\/common\/BookCover|lib\/googleBooks|lib\/questions)$/ }, () => ({ path: 'fixture', namespace: 'test' }));
      builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: fixtureSource, loader: 'js' }));
    } }],
  });
  const module = await import(pathToFileURL(output).href);
  return { ...module, cleanup: () => rm(directory, { recursive: true, force: true }) };
}

export function nodes(tree: any): any[] {
  if (tree == null || typeof tree === 'boolean') return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (typeof tree !== 'object') return [tree];
  return [tree, ...nodes(tree.props?.children)];
}
export function textOf(tree: any): string {
  return nodes(tree).filter(item => typeof item === 'string' || typeof item === 'number').join('');
}
export function control(tree: any, type: string, text: string) {
  const found = nodes(tree).find(item => item.type === type && textOf(item) === text);
  if (!found) throw new Error(`Missing ${type}: ${text}`);
  return found;
}
export function input(tree: any, placeholder: string) {
  const found = nodes(tree).find(item => item.props?.placeholder === placeholder);
  if (!found) throw new Error(`Missing input: ${placeholder}`);
  return found;
}

const fixtureSource = `
export const f = {
  state: [], effects: [], pending: [], listeners: [], books: [], writes: [], batches: [],
  authState: { user: {uid:'mina',nickname:'민아'}, partner:{uid:'sungmo',nickname:'성모'}, spaceId:'space', isAuthenticated:true },
  dataOverrides: {}, discussion: null, failWrite: false, holdProfileWrite: false, profileWrites: [], profileReads: 0,
  authChanged: null, popupCalls: 0, docReads: new Map(), failTransactions: false,
};
let cursor = 0;
export const createContext = () => ({Provider: 'Provider'});
export const useContext = () => f.authState;
export function useState(initial) { const index = cursor++; if (!(index in f.state)) f.state[index] = typeof initial === 'function' ? initial() : initial; return [f.state[index], value => {f.state[index] = typeof value === 'function' ? value(f.state[index]) : value;}]; }
export function useRef(initial) { const index = cursor++; if (!(index in f.state)) f.state[index] = {current:initial}; return f.state[index]; }
export function useEffect(callback, deps) { const index = cursor++; const old = f.effects[index]; if (!old || !deps || deps.some((value,i) => value !== old.deps[i])) { f.pending.push(() => { old?.cleanup?.(); const effect = {deps,cleanup:callback()}; f.effects[index] = effect; }); } }
export const useCallback = callback => callback;
export const jsx = (type, props) => ({type,props}); export const jsxs = jsx; export const Fragment = 'Fragment';
export function render(Component) { cursor = 0; return Component({children:null}); }
export function flushEffects() { for (const callback of f.pending.splice(0)) callback(); }
export function unmount() { for (const effect of f.effects) effect?.cleanup?.(); }
export default {};
export const Link = 'a'; export const useParams = () => ({id: 'book'}); export const useNavigate = () => () => {};
export const useAuth = () => f.authState;
export const useData = () => ({books:f.books, getActiveBooks:()=>f.books, addBook:async data => {f.writes.push(data); if(f.failWrite) throw Error('mock failure');}, updateBook:async()=>{}, deleteBook:async()=>{}, setCurrentBook:async()=>{}, ...f.dataOverrides});
export const BookCover = 'BookCover';
export const POPULAR_BOOKS_DB = [{title:'추천 책',author:'저자'}]; export const searchBooks = async () => POPULAR_BOOKS_DB;
export const getRandomBookQuestion = () => '질문';
export const auth = {currentUser:{uid:'mina',getIdToken:async()=>'test-token'}}; export const db={}; export const googleProvider={};
export const signInWithPopup = async () => {f.popupCalls++; return {user:auth.currentUser};};
export const signOut = async () => {auth.currentUser=null; await f.authChanged(null);};
export const onAuthStateChanged = (_, callback) => { f.authChanged = callback; return () => {}; };
export const doc = (_, ...parts) => parts.join('/'); export const collection = doc;
export const snapshot = data => ({exists:()=>data!=null,data:()=>data,empty:!data?.length, forEach:fn=>(data||[]).forEach(item=>fn({id:item.id,data:()=>item}))});
export const onSnapshot = (ref, callback, error) => {const listener = {ref,callback,error,active:true}; f.listeners.push(listener); return ()=>listener.active=false;};
export function emit(ref, data) { for(const listener of f.listeners) if(listener.active && listener.ref===ref) listener.callback(snapshot(data)); }
export async function getDoc(ref) { f.profileReads++; const value = f.docReads.has(ref) ? f.docReads.get(ref) : {uid:ref.split('/').at(-1),nickname:ref.split('/').at(-1),spaceId:'space'}; return snapshot(value); }
export async function setDoc(ref, data) { if(f.failWrite) throw Error('mock write rejected'); f.writes.push({ref,data}); }
export async function updateDoc(ref, data) { if(f.holdProfileWrite && ref.startsWith('users/')) return new Promise((resolve,reject)=>f.profileWrites.push({resolve,reject})); return setDoc(ref,data); }
export const deleteDoc = setDoc; export const getDocs = async () => snapshot([]);
export const writeBatch = () => { const writes=[]; f.batches.push(writes); return {set:(...args)=>writes.push(args),commit:async()=>{}}; };
export async function runTransaction(_, callback) { if(f.failTransactions) throw Error('mock transaction rejected'); let pending; const result=await callback({get:async ref=>snapshot(ref.includes('/discussions/')?f.discussion:(f.docReads.get(ref)||null)), set:(ref,data)=>pending={ref,data},update:()=>{}}); if(pending) {f.discussion=pending.data;emit(pending.ref,pending.data);} return result; }
export const Search='Icon',Plus='Icon',X='Icon',Loader2='Icon',BookPlus='Icon',PenLine='Icon',BookOpen='Icon',ArrowRight='Icon',Check='Icon',ChevronLeft='Icon',ChevronDown='Icon',ChevronUp='Icon',Trash2='Icon',Edit2='Icon',PlayCircle='Icon',Sparkles='Icon',RefreshCw='Icon',Clock='Icon',Send='Icon',MessageCircle='Icon';
`;
