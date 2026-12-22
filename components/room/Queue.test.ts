// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Queue from './Queue';

vi.mock('./RoomContext', () => ({
  useRoom: () => ({ queue: [], room: { current_song_index: 0 }, canAddSongs: true }),
}));

let host: HTMLDivElement;
let root: Root;
let reachEnd: (() => void) | null;
const fetchMock = vi.fn();
const song = (id: string) => ({ id, title: `Song ${id}`, thumbnail: '', channelTitle: 'Band', durationSeconds: 60 });
const page = (ids: string[], nextPageToken: string | null) => ({ ok: true, json: async () => ({ results: ids.map(song), nextPageToken }) });
const added = () => Array.from(host.ownerDocument.querySelectorAll('.add-btn')).map(b => b.getAttribute('aria-label'));

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('IntersectionObserver', class {
    constructor(cb: (e: { isIntersecting: boolean }[]) => void) { reachEnd = () => cb([{ isIntersecting: true }]); }
    observe() {}
    disconnect() { reachEnd = null; }
  });
  reachEnd = null;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  const props = { searchMatchIndices: [], onAdd: vi.fn() } as unknown as ComponentProps<typeof Queue>;
  act(() => root.render(createElement(Queue, props)));
  act(() => host.querySelector<HTMLButtonElement>('[title^="Add a song"]')!.click());
  fetchMock.mockResolvedValueOnce(page(['a', 'b'], 'P2'));
  type('jazz');
  await act(async () => { document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

function type(value: string) {
  const input = document.querySelector<HTMLInputElement>('[aria-label="Search YouTube or paste a link"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it('appends the next page of the submitted search at the end of the list, without duplicates', async () => {
  type('jazz piano'); // edited but not submitted
  fetchMock.mockResolvedValueOnce(page(['b', 'c'], null));
  await act(async () => { reachEnd!(); });
  expect(fetchMock).toHaveBeenLastCalledWith('/api/youtube/search?q=jazz&pageToken=P2');
  expect(added()).toEqual(['a', 'b', 'c'].map(id => `Add Song ${id} to queue`));
  expect(reachEnd).toBeNull(); // last page
});

it('keeps results after a failed page and retries only on request', async () => {
  fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });
  await act(async () => { reachEnd!(); });
  expect(added()).toHaveLength(2);
  expect(reachEnd).toBeNull();
  fetchMock.mockResolvedValueOnce(page(['c'], null));
  const retry = Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Try again')!;
  await act(async () => { retry.click(); });
  expect(added()).toHaveLength(3);
});

it('stops after five extra pages per search', async () => {
  let n = 0;
  fetchMock.mockImplementation(async () => page([`more${n++}`], `T${n}`));
  for (let i = 0; i < 8; i++) await act(async () => { reachEnd?.(); });
  expect(fetchMock).toHaveBeenCalledTimes(6); // first page + 5
  expect(added()).toHaveLength(7);
  expect(reachEnd).toBeNull();
});
