import test from 'node:test';
import assert from 'node:assert/strict';
import { control, input, nodes, textOf, uiHarness } from './uiHarness';

test('the BOOKMOA landing page starts Google login and allows a retry after cancellation', async t => {
  const h = await uiHarness('src/pages/Login.tsx');
  t.after(h.cleanup);
  let attempts = 0;
  h.f.authState = {
    user: null, hasSpace: false, isAuthenticated: false, loading: false,
    login: async () => {
      if (++attempts === 1) throw { code: 'auth/popup-closed-by-user' };
    },
  };
  const render = () => h.render(h.Component);
  const page = render();
  assert.equal(control(page, 'h1', 'BOOKMOA').type, 'h1');
  assert.ok(nodes(page).some(n => n.props?.src === '/assets/bookmoa-open-book-black.svg'));
  const pending = control(page, 'button', 'Google로 시작하기').props.onClick();
  assert.equal(control(render(), 'button', '로그인 연결 중...').props.disabled, true);
  await pending;
  assert.match(textOf(render()), /로그인 창이 닫혔습니다/);
  await control(render(), 'button', 'Google로 시작하기').props.onClick();
  assert.equal(attempts, 2);
  assert.doesNotMatch(textOf(render()), /로그인 창이 닫혔습니다/);
});

test('signed-in visitors continue through nickname and space setup or go home', async t => {
  const h = await uiHarness('src/pages/Login.tsx');
  t.after(h.cleanup);
  const render = () => {
    const tree = h.render(h.Component);
    h.flushEffects();
    return tree;
  };
  const auth = h.f.authState;
  auth.loading = true;
  assert.match(textOf(render()), /서재를 불러오는 중/);
  auth.loading = false;
  auth.hasSpace = false;
  auth.user.nickname = '';
  assert.ok(nodes(render()).some(n => n.props?.id === 'nickname'));
  auth.user.nickname = '독자';
  const setup = render();
  assert.ok(control(setup, 'button', '새 서재 개설하기'));
  assert.ok(input(setup, '예: SAYU-1234'));
  assert.deepEqual(h.f.navCalls, []);
  auth.hasSpace = true;
  assert.doesNotMatch(textOf(render()), /Google로 시작하기/);
  assert.deepEqual(h.f.navCalls, ['/home']);
});
