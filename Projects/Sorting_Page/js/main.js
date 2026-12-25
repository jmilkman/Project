const $ = id => document.getElementById(id);

const lengthSlider = $('slider');
const delaySlider  = $('slider2');
const algoSelect   = $('algo');
const sortBtn      = $('sort_btn');
const randomizeBtn = $('randomize_array_btn');
const barsBox      = $('bars_container');

const ALGORITHMS = {
  bubble: { name: 'Bubble Sort', complexity: 'O(n²) avg',      sort: bubbleSort },
  merge:  { name: 'Merge Sort',  complexity: 'O(n log n)',     sort: mergeSort },
  quick:  { name: 'Quick Sort',  complexity: 'O(n log n) avg', sort: quickSort },
  heap:   { name: 'Heap Sort',   complexity: 'O(n log n)',     sort: heapSort },
};

const STATUS = {
  idle:    { text: 'State: Idle',     dot: 'bg-outline' },
  running: { text: 'State: Running',  dot: 'bg-primary-container animate-pulse' },
  done:    { text: 'State: Complete', dot: 'bg-secondary-container' },
};

let arr    = [];   // the values being shown
let bars   = [];   // bars[i] is the element for arr[i]
let swaps  = 0;
let checks = 0;

// ─── Controls ─────────────────────────────────────────────────────────────────
lengthSlider.addEventListener('input', newArray);
randomizeBtn.addEventListener('click', newArray);
delaySlider.addEventListener('input', showSettings);
algoSelect.addEventListener('change', showSettings);
sortBtn.addEventListener('click', startSort);

showSettings();
newArray();

function newArray() {
  arr = Array.from({ length: Number(lengthSlider.value) }, () => Math.floor(Math.random() * 95) + 5);
  bars = arr.map(value => {
    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.style.height = value + '%';
    return bar;
  });
  barsBox.replaceChildren(...bars);
  $('slider-val').textContent = `${arr.length} pts`;
  resetMetrics();
  setStatus('idle');
}

function showSettings() {
  const { name, complexity } = ALGORITHMS[algoSelect.value];
  $('slider2-val').textContent = `${delaySlider.value}ms`;
  $('algo-label').textContent = name;
  $('complexity-label').textContent = complexity;
}

async function startSort() {
  const controls = [lengthSlider, algoSelect, randomizeBtn, sortBtn];
  const setDisabled = off => controls.forEach(c => { c.disabled = off; c.classList.toggle('opacity-50', off); });

  const hadFocus = document.activeElement === sortBtn;

  setDisabled(true);
  resetMetrics();
  setStatus('running');
  mark('', ...arr.keys());
  $('canvas').scrollIntoView({ block: 'nearest' });   // it's below the controls on phones
  const started = Date.now();
  const timer = setInterval(() => showTime(Date.now() - started), 500);

  await ALGORITHMS[algoSelect.value].sort();

  clearInterval(timer);
  showTime(Date.now() - started);
  mark('sorted', ...arr.keys());
  setStatus('done');
  setDisabled(false);
  // Disabling the button dropped keyboard focus; put it back unless it has moved on
  if (hadFocus && document.activeElement === document.body) sortBtn.focus({ preventScroll: true });
}

// ─── Display ──────────────────────────────────────────────────────────────────
function setStatus(state) {
  $('status-dot').className = 'w-2 h-2 rounded-full ' + STATUS[state].dot;
  $('status-text').textContent = STATUS[state].text;
}

function showTime(ms) {
  const seconds = Math.floor(ms / 1000);
  const pad = n => String(n).padStart(2, '0');
  $('time-display').textContent = `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
}

function resetMetrics() {
  swaps = checks = 0;
  $('swaps-count').textContent = $('checks-count').textContent = '0';
  showTime(0);
}

function countCheck() { $('checks-count').textContent = (++checks).toLocaleString(); }
function countSwap()  { $('swaps-count').textContent  = (++swaps).toLocaleString(); }

// ─── Steps the sorts are built from ───────────────────────────────────────────
// Colour bars: 'comparing', 'pivot', 'sorted', or '' for the normal colour.
function mark(cls, ...indices) {
  for (const i of indices) bars[i].className = cls ? `bar ${cls}` : 'bar';
}

// Reads the slider each time, so the speed can change mid-sort.
function pause() {
  return new Promise(resolve => setTimeout(resolve, Number(delaySlider.value)));
}

function setValue(i, value) {
  arr[i] = value;
  bars[i].style.height = value + '%';
}

function swap(i, j) {
  const old = arr[i];
  setValue(i, arr[j]);
  setValue(j, old);
  countSwap();
}

// ─── Bubble Sort ──────────────────────────────────────────────────────────────
async function bubbleSort() {
  for (let end = arr.length - 1; end > 0; end--) {
    for (let j = 0; j < end; j++) {
      countCheck();
      mark('comparing', j, j + 1);
      await pause();
      if (arr[j] > arr[j + 1]) {
        swap(j, j + 1);
        await pause();
      }
      mark('', j, j + 1);
    }
    mark('sorted', end);
  }
}

// ─── Merge Sort ───────────────────────────────────────────────────────────────
async function mergeSort(left = 0, right = arr.length - 1) {
  if (left >= right) return;
  const mid = Math.floor((left + right) / 2);
  await mergeSort(left, mid);
  await mergeSort(mid + 1, right);
  await merge(left, mid, right);
}

async function merge(left, mid, right) {
  const a = arr.slice(left, mid + 1);
  const b = arr.slice(mid + 1, right + 1);
  let i = 0, j = 0, k = left;

  while (i < a.length && j < b.length) {
    countCheck();
    mark('comparing', k);
    await pause();
    if (a[i] <= b[j]) {
      setValue(k, a[i++]);
    } else {
      setValue(k, b[j++]);
      countSwap();
    }
    mark('', k++);
  }
  // One side is used up; the rest of the other is already in order
  while (i < a.length) setValue(k++, a[i++]);
  while (j < b.length) setValue(k++, b[j++]);
}

// ─── Quick Sort ───────────────────────────────────────────────────────────────
async function quickSort(low = 0, high = arr.length - 1) {
  if (low >= high) return;
  const p = await partition(low, high);
  await quickSort(low, p - 1);
  await quickSort(p + 1, high);
}

async function partition(low, high) {
  mark('pivot', high);
  let boundary = low;   // everything before this is smaller than the pivot
  for (let j = low; j < high; j++) {
    countCheck();
    mark('comparing', j);
    await pause();
    if (arr[j] < arr[high]) swap(boundary++, j);
    mark('', j);
  }
  swap(boundary, high);
  mark('', high);
  return boundary;
}

// ─── Heap Sort ────────────────────────────────────────────────────────────────
async function heapSort() {
  for (let i = Math.floor(arr.length / 2) - 1; i >= 0; i--) await siftDown(i, arr.length);
  for (let end = arr.length - 1; end > 0; end--) {
    swap(0, end);
    mark('sorted', end);
    await siftDown(0, end);
  }
}

// Move arr[i] down until both its children, within the first `size` items, are smaller.
async function siftDown(i, size) {
  let largest = i;
  for (const child of [2 * i + 1, 2 * i + 2]) {
    if (child >= size) continue;
    countCheck();
    if (arr[child] > arr[largest]) largest = child;
  }
  if (largest === i) return;

  mark('comparing', i, largest);
  await pause();
  swap(i, largest);
  mark('', i, largest);
  await siftDown(largest, size);
}
