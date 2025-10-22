// BytePairEncoder - client-side BPE demo (no model selection)
// Features: learn merges from input, show tokens, vocab, counts, copy buttons.

(function () {
  const el = (id) => document.getElementById(id);

  const inputText = el('inputText');
  const mergeRange = el('mergeRange');
  const mergeValue = el('mergeValue');
  const chkLower = el('chkLower');
  const chkShowEnds = el('chkShowEnds');

  const statCount = el('statCount');
  const statVocab = el('statVocab');
  const statUnique = el('statUnique');

  const tokensWrap = el('tokensWrap');
  const vocabWrap = el('vocabWrap');

  const btnCopyTokens = el('btnCopyTokens');
  const btnCopyCount = el('btnCopyCount');
  const btnSample = el('btnSample');
  const btnClear = el('btnClear');

  const END = '</w>';

  // Utility: debounce
  function debounce(fn, delay = 150) {
    let t;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), delay);
    };
  }

  // Split text into words preserving whitespace boundaries for visualization
  function splitWords(text) {
    // Split by whitespace but capture them to keep position; simple approach
    const parts = text.match(/\S+|\s+/g) || [];
    return parts;
  }

  // Prepare initial symbol sequence for each word
  function wordToSymbols(word, options) {
    const chars = Array.from(word);
    const base = chars.map((c) => c);
    if (options.showEnds) {
      base.push(END);
    }
    return base;
  }

  // Count pair frequencies across a corpus of tokenized words
  function getPairStats(tokenized) {
    const stats = new Map();
    for (const seq of tokenized) {
      for (let i = 0; i < seq.length - 1; i++) {
        const pair = seq[i] + '\u0000' + seq[i + 1]; // use null sep
        stats.set(pair, (stats.get(pair) || 0) + 1);
      }
    }
    return stats;
  }

  function mergePairInSeq(seq, a, b) {
    const merged = [];
    for (let i = 0; i < seq.length; ) {
      if (i < seq.length - 1 && seq[i] === a && seq[i + 1] === b) {
        merged.push(a + b);
        i += 2;
      } else {
        merged.push(seq[i]);
        i += 1;
      }
    }
    return merged;
  }

  function applyMerge(tokenized, a, b) {
    for (let i = 0; i < tokenized.length; i++) {
      tokenized[i] = mergePairInSeq(tokenized[i], a, b);
    }
    return tokenized;
  }

  function learnBPE(words, maxMerges, options) {
    // Initialize tokenized words
    let tokenized = words.map((w) => wordToSymbols(w, options));
    const merges = [];

    for (let m = 0; m < maxMerges; m++) {
      const stats = getPairStats(tokenized);
      if (stats.size === 0) break;

      // find most frequent pair
      let bestPair = null;
      let bestCount = 0;
      for (const [pair, count] of stats.entries()) {
        if (count > bestCount) {
          bestCount = count;
          bestPair = pair;
        }
      }
      if (!bestPair || bestCount < 2) break; // no beneficial merges

      const [a, b] = bestPair.split('\u0000');
      merges.push([a, b]);
      tokenized = applyMerge(tokenized, a, b);
    }

    // Build vocabulary from resulting tokens
    const vocabSet = new Set();
    for (const seq of tokenized) {
      for (const t of seq) vocabSet.add(t);
    }

    return { tokenized, merges, vocab: Array.from(vocabSet).sort((x, y) => x.localeCompare(y)) };
  }

  function tokenizeWithLearned(words, merges, options) {
    let tokenized = words.map((w) => wordToSymbols(w, options));
    for (const [a, b] of merges) {
      tokenized = applyMerge(tokenized, a, b);
    }
    return tokenized;
  }

  function renderTokens(tokenized, rawParts, options) {
    tokensWrap.innerHTML = '';

    // Flatten tokenized but keep whitespace segments
    let idxWord = 0;
    for (const part of rawParts) {
      const isSpace = /^\s+$/.test(part);
      if (isSpace) {
        const chip = document.createElement('div');
        chip.className = 'px-2 py-1 text-slate-400 text-xs';
        chip.textContent = part.replace(/\n/g, '⏎');
        tokensWrap.appendChild(chip);
      } else {
        const seq = tokenized[idxWord++] || [];
        for (const tok of seq) {
          const chip = document.createElement('div');
          chip.className = 'token-chip inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-sm';
          const pretty = tok === END ? '∎' : tok;
          const c = colorStyleFor(tok);
          chip.style.backgroundColor = c.bg;
          chip.style.borderColor = c.border;
          chip.innerHTML = `<span style="color:${c.text}">${escapeHtml(pretty)}</span>`;
          tokensWrap.appendChild(chip);
        }
      }
    }

    const flatTokens = [];
    for (const seq of tokenized) flatTokens.push(...seq);
    statCount.textContent = String(flatTokens.length);
    statUnique.textContent = String(new Set(flatTokens).size);

    // Copy handlers use flat tokens
    btnCopyTokens.onclick = async () => {
      const text = flatTokens.map((t) => (t === END ? '</w>' : t)).join(' ');
      await copy(text);
      flash(btnCopyTokens);
    };
    btnCopyCount.onclick = async () => {
      await copy(String(flatTokens.length));
      flash(btnCopyCount);
    };
  }

  function renderVocab(vocab) {
    vocabWrap.innerHTML = '';
    statVocab.textContent = String(vocab.length);

    for (const v of vocab) {
      const chip = document.createElement('div');
      chip.className = 'token-chip inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/5 border border-white/10 text-xs';
      const c = colorStyleFor(v);
      chip.style.backgroundColor = c.bg;
      chip.style.borderColor = c.border;
      chip.innerHTML = `<span style="color:${c.text}">${escapeHtml(v === END ? '∎' : v)}</span>`;
      vocabWrap.appendChild(chip);
    }
  }

  function preprocess(text, options) {
    let t = text || '';
    if (options.lower) t = t.toLowerCase();
    return t;
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function hueFromString(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h % 360;
  }

  function mapHueToBand(h, start = 280, end = 330) {
    const span = (end - start + 360) % 360 || 360;
    const normalized = h % 360;
    const frac = normalized / 360;
    return Math.round(start + frac * span) % 360;
  }

  function colorStyleFor(token) {
    const base = token === END ? 'END' : token;
    const h = mapHueToBand(hueFromString(base), 280, 330);
    return {
      bg: `hsla(${h}, 72%, 56%, 0.18)`,
      border: `hsla(${h}, 86%, 62%, 0.45)`,
      text: `hsl(${h}, 88%, 82%)`,
    };
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      // fallback
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
  }

  function flash(btn) {
    btn.classList.add('ring-2', 'ring-brand-500/40');
    setTimeout(() => btn.classList.remove('ring-2', 'ring-brand-500/40'), 300);
  }

  const SAMPLE = `Byte Pair Encoding demo. Move the merges slider!`;

  function currentOptions() {
    return {
      lower: chkLower.checked,
      showEnds: chkShowEnds.checked,
    };
  }

  const update = debounce(() => {
    const options = currentOptions();
    const pre = preprocess(inputText.value, options);
    const parts = splitWords(pre);

    // words only (non-whitespace) for learning and tokenization
    const words = parts.filter((p) => !/^\s+$/.test(p));

    const maxMerges = parseInt(mergeRange.value, 10) || 0;
    const { tokenized, merges, vocab } = learnBPE(words, maxMerges, options);

    // Retokenize in original order of parts
    let wi = 0;
    const orderedTokenized = parts.map((p) => (/^\s+$/.test(p) ? null : tokenized[wi++]));

    renderTokens(orderedTokenized.filter(Boolean), parts, options);
    renderVocab(vocab);
  }, 120);

  // Event bindings
  mergeRange.addEventListener('input', () => {
    mergeValue.textContent = mergeRange.value;
    update();
  });
  chkLower.addEventListener('change', update);
  chkShowEnds.addEventListener('change', update);
  inputText.addEventListener('input', update);

  btnSample.addEventListener('click', () => {
    inputText.value = SAMPLE;
    update();
  });
  btnClear.addEventListener('click', () => {
    inputText.value = '';
    update();
  });

  // Initialize
  mergeValue.textContent = mergeRange.value;
  inputText.value = SAMPLE;
  update();
})();
