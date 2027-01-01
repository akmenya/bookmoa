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
    loader: { '.css': 'empty' },
    define: { 'import.meta.env.DEV': 'false' },
    outfile: output, bundle: true, platform: 'node', format: 'esm', jsx: 'automatic', logLevel: 'silent',
    plugins: [{ name: 'firebase-and-ui-fixture', setup(builder) {
      // Isolated consumers run the same hook as their parent provider.
      builder.onResolve({filter: /ActivityContext$/}, () => ({path:'activity', namespace:'provider'}));
      builder.onLoad({filter: /.*/, namespace:'provider'}, () => ({
        contents: "export {useLibraryAlerts as useActivity} from './src/components/layout/useLibraryAlerts';",
        resolveDir: process.cwd(),
      }));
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
  authChanged: null, popupCalls: 0, docReads: new Map(), failTransactions: false, versions:new Map(), transactionAttempts:0, transactionGate:null, flowHistory:[], navCalls:[], routeBookId:'book',
};
let cursor = 0;
export const createContext = () => ({Provider: 'Provider'});
export const useContext = () => f.authState;
export function useState(initial) { const index = cursor++; if (!(index in f.state)) f.state[index] = typeof initial === 'function' ? initial() : initial; return [f.state[index], value => {f.state[index] = typeof value === 'function' ? value(f.state[index]) : value;}]; }
export function useRef(initial) { const index = cursor++; if (!(index in f.state)) f.state[index] = {current:initial}; return f.state[index]; }
export function useEffect(callback, deps) { const index = cursor++; const old = f.effects[index]; if (!old || !deps || deps.some((value,i) => value !== old.deps[i])) { f.pending.push(() => { old?.cleanup?.(); const effect = {deps,cleanup:callback()}; f.effects[index] = effect; }); } }
export const useSyncExternalStore = (_, getSnapshot) => getSnapshot();
export const useCallback = callback => callback;
export function useMemo(callback, deps) {
  const index=cursor++, old=f.state[index];
  if(!old || deps.some((value,i)=>value!==old.deps[i])) f.state[index]={deps,value:callback()};
  return f.state[index].value;
}
export class FieldPath { constructor(...fields) { this.fields=fields; } }
export const jsx = (type, props) => ({type,props}); export const jsxs = jsx; export const Fragment = 'Fragment';
export function render(Component, props={children:null}) { cursor = 0; return Component(props); }
export function flushEffects() { for (const callback of f.pending.splice(0)) callback(); }
export function unmount() { for (const effect of f.effects) effect?.cleanup?.(); }
export default {};
export const Bell='Icon',BookCheck='Icon',Heart='Icon',Reply='Icon',BookHeart='Icon';
export const useLocation = () => f.location ?? {hash:'',key:'initial'};
export const NavLink = 'a', Outlet = 'outlet';
export function useSearchParams() {
  const [params,set] = useState(() => new URLSearchParams(f.location?.search));
  return [params, values => set(new URLSearchParams(values))];
}
export const Link = 'a'; export const useParams = () => ({id: f.routeBookId}); export const useNavigate = () => path => f.navCalls.push(path);
export const useAuth = () => f.authState;
export const useData = () => ({books:f.books, getActiveBooks:()=>f.books.filter(book=>!book.deletedAt), getTrashBooks:()=>f.books.filter(book=>!!book.deletedAt), restoreBook:async()=>{}, permanentlyDeleteBook:async()=>{}, addBook:async data => {f.writes.push(data); if(f.failWrite) throw Error('mock failure');}, updateBook:async()=>{}, deleteBook:async()=>{}, setCurrentBook:async()=>{}, ...f.dataOverrides});
export const BookCover = 'BookCover';
export const POPULAR_BOOKS_DB = [{title:'추천 책',author:'저자'}]; export const searchBooks = async () => POPULAR_BOOKS_DB;
export const getRandomBookQuestion = () => '질문';
export const auth = {currentUser:{uid:'mina',getIdToken:async()=>'test-token'}}; export const db={}; export const googleProvider={};
export const signInWithPopup = async () => {f.popupCalls++; return {user:auth.currentUser};};
export const signOut = async () => {auth.currentUser=null; await f.authChanged(null);};
export const onAuthStateChanged = (_, callback) => { f.authChanged = callback; return () => {}; };
export const doc = (parent, ...parts) => (typeof parent === 'string' ? [parent,...parts] : parts).join('/'); export const collection = doc;
export const deleteField = () => ({__delete:true});
export const where = (field,op,value) => ({field,op,value});
export const query = (path,...filters) => ({path,filters});
export const orderBy = (field,direction) => ({field,direction});
export const serverTimestamp = () => ({serverTime:true});
export const addDoc = (ref,data) => setDoc(ref+'/generated-id',data);
export const snapshot = data => ({exists:()=>data!=null,data:()=>data,empty:!data?.length, forEach:fn=>(data||[]).forEach(item=>fn({id:item.id,data:()=>item}))});
export const onSnapshot = (ref, callback, error) => {const listener = {ref,callback,error,active:true}; f.listeners.push(listener); return ()=>listener.active=false;};
export function emit(ref, data) { if(ref.endsWith('/books')) { for(const item of data) f.docReads.set(ref+'/'+item.id,structuredClone(item)); } for(const listener of f.listeners) if(listener.active && listener.ref===ref) listener.callback(snapshot(data)); }
export async function getDoc(ref) { f.profileReads++; const value = f.docReads.has(ref) ? f.docReads.get(ref) : {uid:ref.split('/').at(-1),nickname:ref.split('/').at(-1),spaceId:'space'}; return snapshot(value); }
function apply(kind,ref,data) {
  f.writes.push({kind,ref,data});
  if(kind==='delete') f.docReads.delete(ref);
  else {
    const value=kind==='update'?{...f.docReads.get(ref)}:{};
    for(const [key,item] of Object.entries(data)) {if(item?.__delete) delete value[key];else value[key]=structuredClone(item);}
    f.docReads.set(ref,value);
    if(ref.includes('/discussions/')) {f.discussion=value;emit(ref,value);}
  }
  f.versions.set(ref,(f.versions.get(ref)||0)+1);
}
export async function setDoc(ref, data) { if(f.failWrite) throw Error('mock write rejected'); apply('set',ref,data); }
export async function updateDoc(ref, data) { if(f.holdProfileWrite && ref.startsWith('users/')) return new Promise((resolve,reject)=>f.profileWrites.push({resolve,reject})); if(f.failWrite) throw Error('mock write rejected');apply('update',ref,data); }
export async function deleteDoc(ref) { if(f.failWrite) throw Error('mock write rejected');apply('delete',ref); }
export async function getDocsFromServer(request) {
  const path=typeof request==='string'?request:request.path;
  let data=path.endsWith('/flowHistory')?f.flowHistory:[...f.docReads.entries()].filter(([key])=>key.startsWith(path+'/')&&!key.slice(path.length+1).includes('/')).map(([key,value])=>({...value,id:key.split('/').at(-1)}));
  for(const filter of request.filters||[]) data=data.filter(item=>item[filter.field]===filter.value);
  return {empty:!data.length,docs:data.map(item=>({id:item.id,data:()=>structuredClone(item)})),forEach:fn=>data.forEach(item=>fn({id:item.id,ref:path+'/'+item.id,data:()=>structuredClone(item)}))};
}
export const getDocs = getDocsFromServer;
export const writeBatch = () => { const writes=[]; f.batches.push(writes); return {set:(ref,data)=>writes.push(['set',ref,data]),update:(ref,data)=>writes.push(['update',ref,data]),delete:ref=>writes.push(['delete',ref]),commit:async()=>{if(f.failWrite)throw Error('mock write rejected');for(const args of writes)apply(...args);}}; };
export async function runTransaction(_, callback) {
  if(f.transactionGate) await f.transactionGate;
  if(f.failTransactions) throw Error('mock transaction rejected');
  for(let attempt=0;attempt<5;attempt++) {
    f.transactionAttempts++;
    const reads=new Map(),writes=[];
    const result=await callback({
      get:async ref=>{if(writes.length)throw Error('read after write');reads.set(ref,f.versions.get(ref)||0);const value=ref.includes('/discussions/')?f.discussion:f.docReads.get(ref);return snapshot(value?structuredClone(value):null);},
      set:(ref,data)=>writes.push(['set',ref,data]),update:(ref,data)=>writes.push(['update',ref,data]),delete:ref=>writes.push(['delete',ref]),
    });
    if([...reads].some(([ref,version])=>(f.versions.get(ref)||0)!==version))continue;
    if(f.failWrite)throw Error('mock write rejected');
    for(const args of writes)apply(...args);
    return result;
  }
  throw Error('mock transaction conflict');
}
export const ImagePlus='Icon',Upload='Icon',LoaderCircle='Icon',RotateCcw='Icon',Search='Icon',Plus='Icon',X='Icon',Loader2='Icon',BookPlus='Icon',PenLine='Icon',BookOpen='Icon',ArrowRight='Icon',Check='Icon',ChevronLeft='Icon',ChevronDown='Icon',ChevronUp='Icon',Trash2='Icon',Edit2='Icon',PlayCircle='Icon',Sparkles='Icon',RefreshCw='Icon',Clock='Icon',Send='Icon',MessageCircle='Icon';
`;
