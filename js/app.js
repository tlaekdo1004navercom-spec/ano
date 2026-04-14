/* ================================
   STATE
================================ */
let PRODUCTS = [];
let SPK = {};
let ANALYZED_NUTRIENTS = [];
let selectedIds = new Set();
let userProfile = { gender: null, age: null, height: null, weight: null, pregnancy: 'none' };

/* ================================
   INIT
================================ */
document.addEventListener('DOMContentLoaded', async () => {
  try {
    const [productsRes, spkRes] = await Promise.all([
      fetch('js/products.json'),
      fetch('js/spk.json')
    ]);
    PRODUCTS = await productsRes.json();
    const spkData = await spkRes.json();
    SPK = spkData.nutrients;
    ANALYZED_NUTRIENTS = Object.keys(SPK);
    restoreFromURL();
  } catch {
    document.getElementById('searchInput').placeholder = '⚠️ 서버 환경(Live Server)에서 실행해 주세요.';
    document.getElementById('searchInput').disabled = true;
  }
});

/* ================================
   URL 파라미터 복원
================================ */
function restoreFromURL() {
  const params = new URLSearchParams(location.search);
  if (!params.get('p')) return;

  const ids = params.get('p').split(',').map(Number).filter(id => PRODUCTS.find(p => p.id === id));
  if (ids.length === 0) return;

  ids.forEach(id => selectedIds.add(id));

  userProfile.gender    = params.get('g') || null;
  userProfile.age       = parseInt(params.get('a'))   || null;
  userProfile.height    = parseFloat(params.get('h')) || null;
  userProfile.weight    = parseFloat(params.get('w')) || null;
  userProfile.pregnancy = params.get('preg') || 'none';

  renderSelectedList();
  updateAnalyzeBtn();

  if (userProfile.gender && userProfile.age && userProfile.height && userProfile.weight) {
    analyze();
  }
}

/* ================================
   PERSONALIZED KDRI
================================ */
function getPersonalizedKDRI(nutrientKey) {
  const meta = SPK[nutrientKey];
  if (!meta) return null;

  const { gender, age, pregnancy } = userProfile;
  const g = gender || 'male';
  const a = age || 30;

  let rda;
  if (g === 'female' && pregnancy === 'pregnancy' && meta.rda.pregnancy != null) {
    rda = meta.rda.pregnancy;
  } else if (g === 'female' && pregnancy === 'lactation' && meta.rda.lactation != null) {
    rda = meta.rda.lactation;
  } else {
    const genderRda = meta.rda[g] || meta.rda.male;
    const breakpoints = [65, 50, 30, 19];
    rda = genderRda['19'];
    for (const bp of breakpoints) {
      if (a >= bp) { rda = genderRda[String(bp)]; break; }
    }
  }

  return { rda, ul: meta.ul, unit: meta.unit, sideEffect: meta.sideEffect };
}

/* ================================
   PROFILE MODAL
================================ */
function openProfileModal() {
  if (selectedIds.size === 0) return;
  document.getElementById('profileModal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeProfileModal() {
  document.getElementById('profileModal').classList.add('hidden');
  document.body.style.overflow = '';
}

function selectGender(gender) {
  userProfile.gender = gender;
  const btnMale   = document.getElementById('btnMale');
  const btnFemale = document.getElementById('btnFemale');
  const pregRow   = document.getElementById('pregnancyRow');

  btnMale.className   = 'flex-1 py-2.5 rounded-xl border-2 text-sm font-bold transition-all ' +
    (gender === 'male'   ? 'border-green-400 text-green-600 bg-green-50' : 'border-gray-200 text-gray-400');
  btnFemale.className = 'flex-1 py-2.5 rounded-xl border-2 text-sm font-bold transition-all ' +
    (gender === 'female' ? 'border-green-400 text-green-600 bg-green-50' : 'border-gray-200 text-gray-400');

  pregRow.classList.toggle('hidden', gender !== 'female');
  if (gender !== 'female') {
    userProfile.pregnancy = 'none';
    document.querySelector('input[name="pregStatus"][value="none"]').checked = true;
  }
}

function submitProfile() {
  const age    = parseInt(document.getElementById('inputAge').value);
  const height = parseFloat(document.getElementById('inputHeight').value);
  const weight = parseFloat(document.getElementById('inputWeight').value);
  const preg   = document.querySelector('input[name="pregStatus"]:checked')?.value || 'none';

  if (!userProfile.gender)                     { showToast('성별을 선택해주세요.'); return; }
  if (!age    || age < 1    || age > 120)      { showToast('올바른 나이를 입력해주세요.'); return; }
  if (!height || height < 50 || height > 250)  { showToast('올바른 키를 입력해주세요.'); return; }
  if (!weight || weight < 10 || weight > 300)  { showToast('올바른 몸무게를 입력해주세요.'); return; }

  userProfile.age = age;
  userProfile.height = height;
  userProfile.weight = weight;
  userProfile.pregnancy = preg;

  closeProfileModal();
  analyze();
}

/* ================================
   현대인 필수 영양소
================================ */
const MODERN_ESSENTIALS = [
  {
    key: '비타민B군', icon: '🧬',
    nutrients: ['비타민B1', '비타민B12', '엽산'],
    desc: '에너지 대사와 신경계 기능 유지에 필수입니다.',
    type: 'group'
  },
  {
    key: '비타민D', icon: '☀️',
    nutrients: ['비타민D'],
    desc: '뼈 건강, 면역력, 기분 조절의 핵심 영양소입니다.',
    type: 'kdri'
  },
  {
    key: '마그네슘', icon: '⚡',
    nutrients: ['마그네슘'],
    desc: '수면 개선, 스트레스 완화, 근육 기능에 관여합니다.',
    type: 'kdri'
  },
  {
    key: '오메가3', icon: '🐟',
    nutrients: ['EPA+DHA'],
    rda: 500, unit: 'mg',
    desc: '심혈관 건강, 염증 억제, 뇌 기능 향상에 도움을 줍니다.',
    type: 'fixed'
  },
  {
    key: '프로바이오틱스', icon: '🦠',
    nutrients: ['유산균'],
    rda: 100, unit: '억CFU',
    desc: '장 건강, 면역력 강화, 피부 개선에 도움을 줍니다.',
    type: 'fixed'
  }
];

function computeEssentials(totals) {
  return MODERN_ESSENTIALS.map(item => {
    if (item.type === 'group') {
      const subResults = item.nutrients.map(n => {
        const kdri  = getPersonalizedKDRI(n);
        const taken = totals[n] || 0;
        const pct   = kdri ? taken / kdri.rda * 100 : 0;
        return { name: n, taken, pct, ok: pct >= 80 };
      });
      const takenAny = subResults.some(r => r.taken > 0);
      const allOk    = subResults.every(r => r.ok);
      let status, label, tagClass;
      if (!takenAny)  { status = 'none'; label = '미섭취';    tagClass = 'tag-low'; }
      else if (allOk) { status = 'ok';   label = '적정';      tagClass = 'tag-ok'; }
      else            { status = 'warn'; label = '부분 섭취'; tagClass = 'tag-warn'; }
      return { ...item, subResults, status, label, tagClass };
    }

    if (item.type === 'kdri') {
      const n     = item.nutrients[0];
      const kdri  = getPersonalizedKDRI(n);
      const taken = totals[n] || 0;
      const pct   = kdri ? taken / kdri.rda * 100 : 0;
      let status, label, tagClass;
      if (taken === 0)                     { status = 'none';   label = '미섭취'; tagClass = 'tag-low'; }
      else if (kdri.ul && taken > kdri.ul) { status = 'danger'; label = '위험';   tagClass = 'tag-danger'; }
      else if (pct > 120)                  { status = 'warn';   label = '과도';   tagClass = 'tag-warn'; }
      else if (pct >= 80)                  { status = 'ok';     label = '적정';   tagClass = 'tag-ok'; }
      else                                 { status = 'low';    label = '부족';   tagClass = 'tag-low'; }
      return { ...item, taken, kdri, pct, status, label, tagClass };
    }

    // fixed
    const n     = item.nutrients[0];
    const taken = totals[n] || 0;
    const pct   = taken / item.rda * 100;
    let status, label, tagClass;
    if (taken === 0)   { status = 'none'; label = '미섭취'; tagClass = 'tag-low'; }
    else if (pct >= 80){ status = 'ok';   label = '적정';  tagClass = 'tag-ok'; }
    else               { status = 'low';  label = '부족';  tagClass = 'tag-warn'; }
    return { ...item, taken, pct, status, label, tagClass };
  });
}

function renderEssentialCards(essentials) {
  return essentials.map((e, i) => {
    let amountHtml = '';
    if (e.type === 'group') {
      const badges = e.subResults.map(r => {
        const cls  = r.ok ? 'tag-ok' : r.taken > 0 ? 'tag-warn' : 'tag-low';
        const mark = r.ok ? '✓' : r.taken > 0 ? '△' : '✗';
        const name = r.name.replace('비타민', '');
        return `<span class="text-xs font-bold px-2 py-0.5 rounded-full ${cls}">${name} ${mark}</span>`;
      }).join('');
      amountHtml = `<div class="flex flex-wrap gap-1.5 mb-2">${badges}</div>`;
    } else if (e.type === 'kdri') {
      amountHtml = `<p class="text-sm text-gray-500 mb-2">섭취량: <strong class="text-gray-800">${e.taken}${e.kdri.unit}</strong> / 권장량: ${e.kdri.rda}${e.kdri.unit}</p>`;
    } else {
      amountHtml = `<p class="text-sm text-gray-500 mb-2">섭취량: <strong class="text-gray-800">${e.taken}${e.unit}</strong> / 권장량: ${e.rda}${e.unit}</p>`;
    }

    const barPct   = e.type === 'group' ? null : Math.min(e.pct || 0, 100);
    const barColor = e.status === 'danger' ? '#E74C3C' : e.status === 'ok' ? '#2ECC71'
                   : e.status === 'none' ? '#d1d5db' : '#f59e0b';
    const barHtml  = barPct !== null ? `
      <div class="relative h-2 bg-gray-100 rounded-full overflow-hidden mb-2">
        <div class="absolute left-0 top-0 h-full rounded-full gauge-fill"
             style="--target-width: ${barPct}%; background: ${barColor};"></div>
      </div>` : '';

    return `
      <div class="bg-white rounded-2xl p-5 shadow-sm fade-in-up delay-${(i % 5) + 1}">
        <div class="flex items-center justify-between mb-3">
          <div class="flex items-center gap-2">
            <span class="text-xl">${e.icon}</span>
            <span class="font-bold text-gray-800">${e.key}</span>
          </div>
          <span class="text-xs font-bold px-2.5 py-1 rounded-full ${e.tagClass}">${e.label}</span>
        </div>
        ${amountHtml}${barHtml}
        <p class="text-xs text-gray-400 leading-relaxed">${e.desc}</p>
      </div>`;
  }).join('');
}

/* ================================
   BMI
================================ */
function calcBMI(height, weight) {
  const h = height / 100;
  const bmi = weight / (h * h);
  let label, color;
  if      (bmi < 18.5) { label = '저체중'; color = '#3498DB'; }
  else if (bmi < 23.0) { label = '정상';   color = '#2ECC71'; }
  else if (bmi < 25.0) { label = '과체중'; color = '#f59e0b'; }
  else                  { label = '비만';   color = '#E74C3C'; }
  return { value: bmi.toFixed(1), label, color };
}

/* ================================
   SEARCH
================================ */
const SEARCH_LIMIT = 50;
let _searchTimer = null;

function handleSearch(query) {
  clearTimeout(_searchTimer);
  _searchTimer = setTimeout(() => _doSearch(query), 150);
}

function _doSearch(query) {
  const dropdown = document.getElementById('searchDropdown');
  const q = query.trim().toLowerCase();

  if (q === '') {
    dropdown.classList.add('hidden');
    return;
  }

  const filtered = PRODUCTS.filter(p =>
    p.name.toLowerCase().includes(q) ||
    p.brand.toLowerCase().includes(q) ||
    Object.keys(p.nutrients).some(n => n.toLowerCase().includes(q))
  );

  if (filtered.length === 0) {
    dropdown.innerHTML = `<div class="px-4 py-3 text-sm text-gray-400">검색 결과가 없습니다.</div>`;
    dropdown.classList.remove('hidden');
    return;
  }

  const shown = filtered.slice(0, SEARCH_LIMIT);
  const moreCount = filtered.length - shown.length;

  dropdown.innerHTML = shown.map(p => {
    const selected = selectedIds.has(p.id);
    return `
      <div
        onclick="toggleProduct(${p.id})"
        class="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-gray-50 transition-colors border-b border-gray-50 last:border-0 ${selected ? 'bg-green-50' : ''}"
      >
        <span class="text-xl">${p.icon}</span>
        <div class="flex-1 min-w-0">
          <div class="text-sm font-semibold text-gray-800 truncate">${p.name}</div>
          <div class="text-xs text-gray-400">${p.brand}</div>
        </div>
        <span class="text-sm font-bold ${selected ? 'text-green-600' : 'text-gray-300'}">
          ${selected ? '✓ 선택됨' : '+ 추가'}
        </span>
      </div>
    `;
  }).join('');

  if (moreCount > 0) {
    dropdown.innerHTML += `<div class="px-4 py-2.5 text-xs text-gray-400 text-center border-t border-gray-100">검색어를 더 입력하면 범위가 좁혀집니다 (${moreCount}개 더 있음)</div>`;
  }

  dropdown.classList.remove('hidden');
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('#searchBox')) {
    document.getElementById('searchDropdown').classList.add('hidden');
  }
});

/* ================================
   TOGGLE PRODUCT
================================ */
function toggleProduct(id) {
  if (selectedIds.has(id)) { selectedIds.delete(id); } else { selectedIds.add(id); }
  renderSelectedList();
  handleSearch(document.getElementById('searchInput').value);
  updateAnalyzeBtn();
}

function renderSelectedList() {
  const list = document.getElementById('selectedList');
  const hint = document.getElementById('emptyHint');

  if (selectedIds.size === 0) {
    list.innerHTML = '';
    hint.classList.remove('hidden');
    return;
  }
  hint.classList.add('hidden');

  list.innerHTML = [...selectedIds].map(id => {
    const p = PRODUCTS.find(x => x.id === id);
    return `
      <span class="inline-flex items-center gap-1 bg-green-50 border border-green-200 text-green-800 text-sm font-medium px-3 py-1.5 rounded-full">
        ${p.icon} ${p.name}
        <button onclick="toggleProduct(${id})" class="ml-1 text-green-400 hover:text-red-500 transition-colors font-bold">×</button>
      </span>
    `;
  }).join('');
}

function updateAnalyzeBtn() {
  document.getElementById('analyzeBtn').disabled = selectedIds.size === 0;
}

/* ================================
   ANALYSIS LOGIC
================================ */
function analyze() {
  if (selectedIds.size === 0) return;

  // 1. 성분 합산
  const totals = {};
  [...selectedIds].forEach(id => {
    const p = PRODUCTS.find(x => x.id === id);
    Object.entries(p.nutrients).forEach(([nutrient, data]) => {
      if (!totals[nutrient]) totals[nutrient] = 0;
      totals[nutrient] += data.amount;
    });
  });

  // 2. 개인별 KDRI 기준으로 평가
  const results = [];
  let totalScore = 0;

  ANALYZED_NUTRIENTS.forEach(nutrient => {
    const kdri  = getPersonalizedKDRI(nutrient);
    const taken = totals[nutrient] || 0;
    const pct   = taken / kdri.rda * 100;

    let status, label, colorClass, tagClass, score;

    if (taken === 0) {
      status = 'low';    label = '부족'; colorClass = 'text-blue-600';   tagClass = 'tag-low';    score = 50;
    } else if (kdri.ul && taken > kdri.ul) {
      status = 'danger'; label = '위험'; colorClass = 'text-red-600';    tagClass = 'tag-danger'; score = 10;
    } else if (pct > 120) {
      status = 'warn';   label = '과도'; colorClass = 'text-yellow-600'; tagClass = 'tag-warn';   score = 60;
    } else if (pct >= 80) {
      status = 'ok';     label = '적정'; colorClass = 'text-green-600';  tagClass = 'tag-ok';     score = 100;
    } else {
      status = 'low';    label = '부족'; colorClass = 'text-blue-600';   tagClass = 'tag-low';    score = 50;
    }

    results.push({ nutrient, taken, kdri, pct, status, label, colorClass, tagClass, score });
    totalScore += score;
  });

  const avgScore = Math.round(totalScore / results.length);

  // 3. 현대인 필수 영양소 체크
  const essentials = computeEssentials(totals);

  // 4. 전체 진단 멘트
  const hasDanger = results.some(r => r.status === 'danger');
  const hasWarn   = results.some(r => r.status === 'warn');
  let overallLabel, overallColor, overallBg;
  if (hasDanger) { overallLabel = '위험합니다'; overallColor = '#E74C3C'; overallBg = '#fee2e2'; }
  else if (hasWarn) { overallLabel = '과도합니다'; overallColor = '#f59e0b'; overallBg = '#fef3c7'; }
  else               { overallLabel = '적절합니다'; overallColor = '#2ECC71'; overallBg = '#d1fae5'; }

  renderResult({ results, avgScore, essentials, overallLabel, overallColor, overallBg });
}

/* ================================
   PRODUCT RECOMMENDATION
================================ */
const FALLBACK_NUTRIENTS = ['EPA+DHA', '유산균', '마그네슘', '비타민D', '비타민C'];

function getRecommendedProducts(results) {
  const usedIds = new Set(selectedIds);
  const recs = [];

  // 1순위: 부족/미섭취 영양소를 가장 심한 순으로
  const deficient = results
    .filter(r => r.status === 'low' || r.status === 'none')
    .sort((a, b) => a.pct - b.pct);

  for (const def of deficient) {
    if (recs.length >= 3) break;
    const match = PRODUCTS
      .filter(p => !usedIds.has(p.id) && p.nutrients[def.nutrient])
      .sort((a, b) => (b.nutrients[def.nutrient]?.amount || 0) - (a.nutrients[def.nutrient]?.amount || 0))[0];
    if (!match) continue;
    usedIds.add(match.id);
    const pctStr = def.pct > 0 ? ` (현재 권장량의 ${Math.round(def.pct)}% 섭취 중)` : '';
    recs.push({
      product: match,
      badge: '부족 성분 보충',
      badgeColor: '#3498DB',
      reason: `현재 <strong>${def.nutrient}</strong> 섭취가 부족합니다${pctStr}. 이 제품으로 효과적으로 보충할 수 있습니다.`
    });
  }

  // 2순위: 기본 건강 관리용 (부족 제품이 3개 미만일 때)
  for (const nut of FALLBACK_NUTRIENTS) {
    if (recs.length >= 3) break;
    const match = PRODUCTS
      .filter(p => !usedIds.has(p.id) && p.nutrients[nut])
      .sort((a, b) => (b.nutrients[nut]?.amount || 0) - (a.nutrients[nut]?.amount || 0))[0];
    if (!match) continue;
    usedIds.add(match.id);
    recs.push({
      product: match,
      badge: '기본 건강 관리',
      badgeColor: '#2ECC71',
      reason: `현재 영양소 균형은 양호하지만, <strong>${nut}</strong>은 현대인에게 꾸준한 보충이 권장됩니다.`
    });
  }

  return recs;
}

function renderRecommendCards(recs) {
  if (recs.length === 0) return '';

  const cards = recs.map((r, i) => {
    const shopUrl = `https://search.shopping.naver.com/search/all?query=${encodeURIComponent(r.product.name)}`;
    return `
      <div class="bg-white rounded-2xl p-5 shadow-sm fade-in-up delay-${i + 1} flex gap-4 items-start">
        <div class="text-4xl flex-shrink-0 pt-1">${r.product.icon}</div>
        <div class="flex-1 min-w-0">
          <span class="inline-block text-xs font-bold px-2 py-0.5 rounded-full mb-2"
                style="background:${r.badgeColor}22; color:${r.badgeColor}">
            ${r.badge}
          </span>
          <div class="text-sm font-bold text-gray-800 truncate mb-0.5">${r.product.name}</div>
          <div class="text-xs text-gray-400 mb-2">${r.product.brand}</div>
          <p class="text-xs text-gray-600 leading-relaxed mb-3">${r.reason}</p>
          <a href="${shopUrl}" target="_blank" rel="noopener noreferrer"
             class="inline-flex items-center gap-1 text-xs font-bold px-4 py-2 rounded-full transition-all hover:opacity-80 active:scale-95"
             style="background:#2ECC71; color:white;">
            구매하러 가기 →
          </a>
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="bg-white rounded-2xl shadow-sm overflow-hidden mb-6 fade-in-up delay-5">
      <div class="px-5 py-4 border-b border-gray-50 flex items-center gap-2">
        <span class="text-xl">🎯</span>
        <h3 class="font-bold text-gray-700">ANO 추천 제품 TOP ${recs.length}</h3>
      </div>
      <div class="p-5 grid gap-4">${cards}</div>
      <p class="px-5 pb-4 text-xs text-gray-400">* 추천 제품은 분석된 부족 성분을 기준으로 자동 선정됩니다. 구매 전 전문의와 상담하세요.</p>
    </div>
  `;
}

/* ================================
   RENDER RESULT
================================ */
function renderResult({ results, avgScore, essentials, overallLabel, overallColor, overallBg }) {
  const section  = document.getElementById('resultSection');
  const content  = document.getElementById('resultContent');
  const { gender, age, height, weight, pregnancy } = userProfile;

  const selectedProducts = [...selectedIds].map(id => PRODUCTS.find(x => x.id === id));

  // 프로필 헤더 텍스트
  const genderLabel = gender === 'female' ? '여성' : '남성';
  const pregLabel   = pregnancy === 'pregnancy' ? ' · 임신 중' : pregnancy === 'lactation' ? ' · 수유 중' : '';
  const profileText = `${age}세 ${genderLabel}${pregLabel} 기준 분석 결과입니다.`;

  // BMI
  const bmi = calcBMI(height, weight);
  const bmiHtml = `
    <div class="flex items-center gap-2 mt-3 justify-center flex-wrap">
      <span class="text-xs text-gray-400">BMI</span>
      <span class="text-sm font-bold" style="color:${bmi.color}">${bmi.value}</span>
      <span class="text-xs px-2 py-0.5 rounded-full font-bold" style="background:${bmi.color}22; color:${bmi.color}">${bmi.label}</span>
      <span class="text-xs text-gray-300">|</span>
      <span class="text-xs text-gray-400">${height}cm · ${weight}kg</span>
    </div>
  `;

  // 선택된 제품 태그
  const productTags = selectedProducts.map(p =>
    `<span class="inline-flex items-center gap-1 bg-white border border-gray-200 text-gray-700 text-xs font-medium px-2.5 py-1 rounded-full">${p.icon} ${p.name}</span>`
  ).join('');

  // 현대인 필수 영양소 카드
  const essentialCards = renderEssentialCards(essentials);

  // 전체 영양소 표
  const nutrientRows = results.map(r => {
    const barPct  = r.taken === 0 ? 0 : Math.min(r.pct, 200);
    const barColor = r.status === 'danger' ? '#E74C3C' : r.status === 'warn' ? '#f59e0b'
                   : r.status === 'low'    ? '#93c5fd' : '#2ECC71';
    return `
      <tr class="border-b border-gray-50 hover:bg-gray-50 transition-colors">
        <td class="py-2.5 px-3 text-sm font-medium text-gray-700 cursor-pointer hover:text-green-600 transition-colors select-none" onclick="showNutrientInfo('${r.nutrient}')">
          ${r.nutrient} <span class="text-gray-300 text-xs">ⓘ</span>
        </td>
        <td class="py-2.5 px-3 text-sm text-gray-600 text-right">${r.taken || 0}${r.kdri.unit}</td>
        <td class="py-2.5 px-3 text-sm text-gray-400 text-right">${r.kdri.rda}${r.kdri.unit}</td>
        <td class="py-2.5 px-3">
          <div class="flex items-center gap-2">
            <div class="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden min-w-[60px]">
              <div class="h-full rounded-full transition-all" style="width:${Math.min(barPct, 100)}%; background:${barColor};"></div>
            </div>
            <span class="text-xs font-bold px-2 py-0.5 rounded-full ${r.tagClass} whitespace-nowrap">${r.label}</span>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // 추천 멘트
  const lowNutrients    = results.filter(r => r.status === 'low').map(r => r.nutrient);
  const dangerNutrients = results.filter(r => r.status === 'danger').map(r => r.nutrient);
  const recommendText = dangerNutrients.length > 0
    ? `<strong class="text-red-600">${dangerNutrients.join(', ')}</strong>가 상한량을 초과했습니다. 즉시 섭취량을 조절하고 전문의와 상담하세요.`
    : lowNutrients.length > 0
    ? `<strong class="text-blue-600">${lowNutrients.slice(0, 3).join(', ')}</strong> 섭취가 부족합니다. 아래 추천 제품으로 보충을 고려해보세요.`
    : '현재 선택하신 영양제 조합이 전반적으로 균형 잡혀 있습니다. 꾸준히 유지하세요!';

  // 추천 제품 TOP 3
  const recs = getRecommendedProducts(results);
  const recommendCardsHtml = renderRecommendCards(recs);

  content.innerHTML = `
    <div class="fade-in-up delay-1">
      <!-- 진단 헤더 -->
      <div class="rounded-2xl p-6 mb-6 text-center" style="background:${overallBg}">
        <p class="text-sm font-medium text-gray-500 mb-1">${profileText}</p>
        <h2 class="text-3xl font-black mb-1" style="color:${overallColor}">${overallLabel}</h2>
        ${bmiHtml}
        <div class="flex justify-center mt-4">
          <div class="score-ring" style="color:${overallColor}; box-shadow: 0 0 0 8px ${overallBg};">${avgScore}</div>
        </div>
        <p class="text-xs text-gray-400 mt-2">종합 균형 점수 (100점 만점)</p>
      </div>

      <!-- 분석된 영양제 -->
      <div class="bg-white rounded-2xl p-5 mb-6 shadow-sm fade-in-up delay-2">
        <h3 class="font-bold text-gray-700 text-sm mb-3">분석된 영양제</h3>
        <div class="flex flex-wrap gap-2">${productTags}</div>
      </div>

      <!-- 현대인 필수 영양소 -->
      <h3 class="font-bold text-gray-700 mb-3 fade-in-up delay-2">현대인 필수 영양소 체크</h3>
      <div class="grid gap-4 mb-6">${essentialCards}</div>

      <!-- 전체 영양소 테이블 -->
      <div class="bg-white rounded-2xl shadow-sm overflow-hidden mb-6 fade-in-up delay-4">
        <div class="px-5 py-4 border-b border-gray-50">
          <h3 class="font-bold text-gray-700">전체 영양소 현황</h3>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left">
            <thead>
              <tr class="bg-gray-50 text-xs text-gray-400 uppercase tracking-wide">
                <th class="py-2.5 px-3">영양소</th>
                <th class="py-2.5 px-3 text-right">섭취량</th>
                <th class="py-2.5 px-3 text-right">권장량</th>
                <th class="py-2.5 px-3">상태</th>
              </tr>
            </thead>
            <tbody>${nutrientRows}</tbody>
          </table>
        </div>
      </div>

      <!-- 밸런스 가이드 요약 -->
      <div class="bg-white rounded-2xl p-6 shadow-sm fade-in-up delay-5 mb-6">
        <div class="flex items-center gap-2 mb-3">
          <span class="text-xl">💡</span>
          <h3 class="font-bold text-gray-700">ANO가 제안하는 최적의 밸런스 가이드</h3>
        </div>
        <p class="text-sm text-gray-600 leading-relaxed">${recommendText}</p>
        <p class="text-xs text-gray-400 mt-3">* 본 결과는 참고용이며, 정확한 진단은 전문의와 상담하세요.</p>
      </div>

      <!-- 추천 제품 TOP 3 -->
      ${recommendCardsHtml}

      <!-- 버튼 -->
      <div class="flex flex-col sm:flex-row justify-center gap-3 mt-8 fade-in-up delay-5">
        <button onclick="resetAnalysis()" class="text-white font-bold px-8 py-3 rounded-full hover:scale-105 active:scale-95 transition-all" style="background:#2ECC71">
          ← 다시 분석하기
        </button>
        <button onclick="shareResult()" class="font-bold px-8 py-3 rounded-full hover:scale-105 active:scale-95 transition-all border-2" style="color:#2ECC71; border-color:#2ECC71; background:white;">
          🔗 결과 공유하기
        </button>
      </div>
    </div>
  `;

  section.classList.add('visible');
  setTimeout(() => section.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
}

/* ================================
   NUTRIENT INFO POPUP
================================ */
function showNutrientInfo(key) {
  const meta = SPK[key];
  if (!meta || !meta.info) return;
  const { benefits, deficiency, excess, foods } = meta.info;

  document.getElementById('niName').textContent     = key;
  document.getElementById('niBenefits').textContent  = benefits;
  document.getElementById('niDeficiency').textContent = deficiency;
  document.getElementById('niExcess').textContent    = excess;
  document.getElementById('niFoods').textContent     = foods;
  document.getElementById('nutrientModal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeNutrientModal() {
  document.getElementById('nutrientModal').classList.add('hidden');
  document.body.style.overflow = '';
}

/* ================================
   RESET & SHARE
================================ */
function resetAnalysis() {
  document.getElementById('selectSection').scrollIntoView({ behavior: 'smooth' });
}

function shareResult() {
  const params = new URLSearchParams({
    p:    [...selectedIds].join(','),
    g:    userProfile.gender   || '',
    a:    userProfile.age      || '',
    h:    userProfile.height   || '',
    w:    userProfile.weight   || '',
    preg: userProfile.pregnancy || 'none'
  });
  const base = new URL('sub/result.html', location.href).href;
  const url  = `${base}?${params}`;

  if (navigator.clipboard) {
    navigator.clipboard.writeText(url).then(() => showToast('링크가 클립보드에 복사되었습니다! 🔗'));
  } else {
    const ta = document.createElement('textarea');
    ta.value = url;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast('링크가 클립보드에 복사되었습니다! 🔗');
  }
}

function showToast(msg) {
  const existing = document.getElementById('toast');
  if (existing) existing.remove();
  const toast = document.createElement('div');
  toast.id = 'toast';
  toast.textContent = msg;
  toast.style.cssText = `
    position: fixed; bottom: 32px; left: 50%; transform: translateX(-50%);
    background: #1f2937; color: white; font-size: 14px; font-weight: 600;
    padding: 12px 24px; border-radius: 999px; z-index: 9999;
    box-shadow: 0 8px 24px rgba(0,0,0,0.25);
    animation: fadeInUp 0.3s ease forwards;
  `;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}
