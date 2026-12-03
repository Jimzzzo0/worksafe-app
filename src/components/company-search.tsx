import { Link } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import CompanyMap from '@/components/company-map';
const base = Platform.OS === 'web' ? '' : (process.env.EXPO_PUBLIC_WORKSAFE_URL ?? '').replace(/\/$/, '');
const aiEndpoint = base + '/api/analyze-company';
const canLoadMap = Platform.OS === 'web' || /^https?:\/\/[^\s/]+$/i.test(base);
const defaultAdvicePrompt = '請挑一筆有寫原因的裁罰，用白話告訴我：當時發生了什麼事？為什麼被罰？';
type AnalysisField = 'summary' | 'violation_types' | 'penalty_explanation' | 'risk_analysis' | 'job_seeker_advice' | 'conclusion';
type PenaltyCase = {
  id: string;
  employer?: string;
  authority?: string;
  fine?: number | string | null;
  date?: string;
  number?: string;
  law?: string;
  content?: string;
  article_notes?: { title: string; summary: string; url: string }[];
};
type AnswerSource = PenaltyCase & { reference: number };
type Analysis = { status: 'success' | 'partial_success' | 'no_records' | 'record_advice'; record_count: number; risk?: { score: number; level: string; case_count: number } | null; records?: Record<string, unknown>[]; penalty_cases?: PenaltyCase[]; warning: string | null; answer?: { text: string; sources: AnswerSource[] } | null; analysis: Record<AnalysisField, string>; };
type SubmittedReply = { company: string; question: string; answer?: string; sources?: AnswerSource[] };
function normName(v: string) { return v.replace(/\s*[(（][^()（）]*[)）]\s*$/g, '').replace(/\s+/g, '').trim(); }
function extractCandidates(result: Analysis, fallbackName: string): string[] {
  const names = new Set<string>();
  for (const r of result.records ?? []) {
    const raw = r['事業單位名稱或負責人'] ?? r['事業單位名稱'] ?? r['公司名稱'] ?? r['company_name'] ?? r['name'];
    if (typeof raw === 'string' && raw.trim()) names.add(raw.trim());
  }
  if (names.size === 0 && result.record_count > 0 && fallbackName.trim()) names.add(fallbackName.trim());
  return Array.from(names);
}
function extractAddress(result: Analysis | undefined, targetCompany: string): string {
  const cleanTarget = normName(targetCompany);
  let firstAddr = '';
  for (const r of result?.records ?? []) {
    const addr = String(r['business_address'] ?? r['公司地址'] ?? r['地址'] ?? '').trim();
    if (!addr) continue;
    if (!firstAddr) firstAddr = addr;
    const rawName = String(r['事業單位名稱或負責人'] ?? r['事業單位名稱'] ?? r['公司名稱'] ?? r['company_name'] ?? '').trim();
    if (cleanTarget && (normName(rawName) === cleanTarget || normName(rawName).includes(cleanTarget) || cleanTarget.includes(normName(rawName)))) {
      return addr;
    }
  }
  return firstAddr;
}
async function fetchCompanyAddress(target: string) {
  if (!base || !target.trim()) return "";
  const norm = (v: string) => v.replace(/\s*[\(\uFF08][^\)\uFF09]*[\)\uFF09]\s*$/g, "").replace(/\s+/g, "").trim();
  for (const q of Array.from(new Set([norm(target), target.trim()]))) {
    const r = await fetch(base + "/api/penalties?q=" + encodeURIComponent(q));
    if (!r.ok) continue;
    const d = await r.json();
    const rows = Array.isArray(d) ? d : (d.records || d.data || []);
    const m = rows.find((x: any) => String(x.business_address || x["\u516c\u53f8\u5730\u5740"] || x["\u5730\u5740"] || "").trim()) || rows[0];
    const a = m ? String(m.business_address || m["\u516c\u53f8\u5730\u5740"] || m["\u5730\u5740"] || m.address || m.addr || "").trim() : "";
    if (a) return a;
  }
  return "";
}

function CaseCard({ item, company }: { item: PenaltyCase; company: string }) {
  const [expanded, setExpanded] = useState(false);
  const [answer, setAnswer] = useState('');
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function explain() {
    if (pending.current || answer) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setFailure('');
    try {
      const response = await fetch(aiEndpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ company_name: company, case_id: item.id, advice_prompt: '只解釋這一筆公告。用「發生什麼事」和「為什麼被罰」分兩行，每段一兩句白話。資料不足就說明缺什麼。' }),
      });
      if (!response.ok) throw new Error(response.status === 404 ? '這筆紀錄有變動，請重新整理。' : '服務暫時無法連線，請再試一次。');
      const data: Analysis = await response.json();
      if (data.status !== 'success' || !data.answer?.text) throw new Error(data.warning || '這次未取得 AI 解釋，可以先查看公告原文。');
      setAnswer(data.answer.text.replace(/【紀錄1】/g, '').trim());
    } catch (err) {
      if (!controller.signal.aborted) setFailure(err instanceof Error ? err.message : '暫時無法解釋這筆公告。');
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <View style={styles.addrCard}>
      <Text style={styles.meta}>{item.date || '日期未提供'}・罰鍰{item.fine == null || item.fine === '' ? '未提供' : ` ${Number(item.fine).toLocaleString()} 元`}</Text>
      <Text style={styles.caseTitle}>{item.content || item.law || '公告未載明內容'}</Text>
      <Text style={styles.meta}>{item.law || '法條未提供'}</Text>
      <Pressable accessibilityRole="button" disabled={busy || !!answer} onPress={() => void explain()} style={styles.button}><Text style={styles.buttonText}>{busy ? '正在讀這筆公告…' : answer ? '這筆公告的白話解釋' : '看懂這一筆'}</Text></Pressable>
      {!!answer && <Text accessibilityLiveRegion="polite" style={styles.body}>{answer}</Text>}
      {!!failure && <Text accessibilityRole="alert" style={styles.body}>{failure}</Text>}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}><Text style={styles.characterLink}>{expanded ? '收合公告原文' : '查看公告原文'}</Text></Pressable>
      {expanded && <View style={styles.field}>
        <Text style={styles.body}>公告列名：{item.employer || '未提供'}（雇主身分待核對）</Text>
        <Text style={styles.body}>處分字號：{item.number || '未提供'}　主管機關：{item.authority || '未提供'}</Text>
        {item.article_notes?.map(note => <View key={note.url} style={styles.field}><Text style={styles.body}>{note.summary}</Text><Pressable accessibilityRole="link" onPress={() => void Linking.openURL(note.url)}><Text style={styles.characterLink}>查閱{note.title}原文</Text></Pressable></View>)}
      </View>}
    </View>
  );
}

function CaseList({ company, cases }: { company: string; cases: PenaltyCase[] }) {
  const [limit, setLimit] = useState(3);
  return <View style={styles.results}>
    <Text style={styles.heading}>📋 裁罰公告</Text>
    {cases.slice(0, limit).map((item, index) => <CaseCard key={item.id + ':' + index} company={company} item={item} />)}
    {limit < cases.length && <Pressable accessibilityRole="button" onPress={() => setLimit(limit + 5)}><Text style={styles.characterLink}>查看其他裁罰（還有 {cases.length - limit} 筆）</Text></Pressable>}
    <Text style={styles.meta}>來源：七張公開勞動裁罰資料表，單次最多 50 筆。資料更新日期未提供。</Text>
  </View>;
}

export default function SearchScreen({ initialCompany = '' }: { initialCompany?: string }) {
  const [input, setInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [candidates, setCandidates] = useState<string[]>([]);
  const [company, setCompany] = useState(initialCompany);
  const [focusAddr, setFocusAddr] = useState('');
  const [mapNonce, setMapNonce] = useState(0);
  const [advicePrompt, setAdvicePrompt] = useState(defaultAdvicePrompt);
  const [submittedReply, setSubmittedReply] = useState<SubmittedReply>();
  const [analysis, setAnalysis] = useState<Analysis>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(() => Boolean(initialCompany && canLoadMap));
  const [showRiskMethod, setShowRiskMethod] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);
  useEffect(() => () => activeRequest.current?.abort(), []);
  useEffect(() => {
    if (!initialCompany || !canLoadMap) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    fetch(aiEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ company_name: initialCompany, generate_ai: false }), signal: controller.signal })
      .then(async r => { if (!r.ok) throw new Error('無法載入公司資料，請稍後再試。'); const d: Analysis = await r.json(); if (!controller.signal.aborted) { setAnalysis(d); setFocusAddr(extractAddress(d, initialCompany)); setError(''); } })
      .catch(err => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '無法載入公司資料，請稍後再試。'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [initialCompany]);
  const submit = async () => {
    const name = input.trim(); if (!name || !canLoadMap) return;
    setSubmittedReply(undefined);
    activeRequest.current?.abort(); const controller = new AbortController(); activeRequest.current = controller;
    setKeyword(name); setCandidates([]); setCompany(''); setFocusAddr(''); setAnalysis(undefined); setError(''); setLoading(true);
    try {
      const res = await fetch(aiEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ company_name: name, generate_ai: false }), signal: controller.signal });
      if (!res.ok) throw new Error('無法載入公司資料，請稍後再試。');
      const d: Analysis = await res.json();
      if (!controller.signal.aborted) { setCandidates(extractCandidates(d, name)); setError(''); }
    } catch (err) { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '無法載入公司資料，請稍後再試。'); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  };
  const selectCompany = async (selectedName: string) => {
    if (!selectedName) return;
    setSubmittedReply(undefined);
    activeRequest.current?.abort(); const controller = new AbortController(); activeRequest.current = controller;
    setCompany(selectedName); setFocusAddr(''); setMapNonce(0); setAnalysis(undefined); setError(''); setLoading(true);
    try {
      const res = await fetch(aiEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ company_name: selectedName, generate_ai: false }), signal: controller.signal });
      if (!res.ok) throw new Error('無法載入公司資料，請稍後再試。');
      const d: Analysis = await res.json();
      if (!controller.signal.aborted) { setAnalysis(d); const fallbackAddr = extractAddress(d, selectedName); setFocusAddr(fallbackAddr); void fetchCompanyAddress(selectedName).then(apiAddr => { if (!controller.signal.aborted && apiAddr) setFocusAddr(apiAddr); }).catch(() => {}); setError(''); }
    } catch (err) { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '無法載入公司資料，請稍後再試。'); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  };
  const jumpToAddress = (addr: string) => {
    const clean = addr.trim();
    if (!clean) return;
    setFocusAddr(clean);
    setMapNonce(n => n + 1);
  };
  const analyze = async () => {
    if (loading || !company) return;
    const question = advicePrompt.trim() || defaultAdvicePrompt;
    const submitted = { company, question };
    setSubmittedReply(submitted);
    activeRequest.current?.abort(); const controller = new AbortController(); activeRequest.current = controller;
    setLoading(true); setError('');
    try {
      const res = await fetch(aiEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ company_name: company, advice_prompt: question }), signal: controller.signal });
      if (!res.ok) throw new Error('AI 查詢目前無法使用，請稍後再試。');
      const d: Analysis = await res.json();
      if (!controller.signal.aborted) {
        setSubmittedReply({
          ...submitted,
          answer: d.status === 'success' ? d.answer?.text || d.analysis.penalty_explanation : d.warning || d.analysis.summary,
          sources: d.answer?.sources,
        });
        setAnalysis(d);
        if (!focusAddr) setFocusAddr(extractAddress(d, company));
        setError('');
      }
    } catch (err) { if (!controller.signal.aborted) setError(err instanceof Error && err.message ? err.message : 'AI 查詢失敗'); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  };
  const activeAddress = focusAddr || extractAddress(analysis, company);
  const mapQuery = [company, mapNonce > 0 && activeAddress ? activeAddress : '', mapNonce > 0 ? String(mapNonce) : ''].filter(Boolean).join('|');
  const mapView = canLoadMap ? <CompanyMap url={base + '/map?embed=1&app=1' + (company ? '&q=' + encodeURIComponent(company) : '') + (mapNonce > 0 && activeAddress ? '&addr=' + encodeURIComponent(activeAddress) + '&t=' + mapNonce : '') + (mapQuery ? '&tag=' + encodeURIComponent(mapQuery) : '')} /> : <Text style={styles.body}>請在 App 專案的 .env 設定 EXPO_PUBLIC_WORKSAFE_URL，再重新啟動 Expo。設定方式見 README。</Text>;
  const risk = analysis?.risk;
  const reply = submittedReply?.company === company ? submittedReply : undefined;
  const riskColor = risk?.level === '高' ? '#a52e3b' : risk?.level === '中' ? '#9b560b' : '#23704f';
  const advice = analysis?.analysis.job_seeker_advice;
  const summaryCard = (
    <View style={styles.summaryCard}>
      {risk ? (
        <>
          <View style={styles.scoreRow}>
            <Text style={[styles.score, { color: riskColor }]}>{Math.round(risk.score)}</Text>
            <Text style={styles.scoreTotal}>／100 避雷指數</Text>
            <Text style={[styles.level, { backgroundColor: riskColor }]}>{risk.level}風險</Text>
          </View>
          <View style={styles.scoreTrack}><View style={{ width: `${risk.score}%`, backgroundColor: riskColor, height: '100%' }} /></View>
        </>
      ) : (
        <Text style={styles.body}>{analysis ? '完整名稱沒有相符的案件，無法計分。' : error ? '暫時無法載入分數。' : '正在載入分數…'}</Text>
      )}
      {!!analysis && <Text style={styles.body}>查到 {analysis.record_count} 筆候選裁罰紀錄{risk ? `，計分案件 ${risk.case_count} 筆` : ''}</Text>}
      <Pressable accessibilityRole='button' accessibilityState={{ expanded: showRiskMethod }} onPress={() => setShowRiskMethod(v => !v)} style={styles.methodButton}><Text style={styles.characterLink}>{showRiskMethod ? '收合計算方式 ▲' : '分數怎麼算？ ▼'}</Text></Pressable>
      {showRiskMethod && (
        <View style={styles.field}>
          <Text style={styles.body}>依名稱完整比對的案件計算（團隊暫定分級）：各案件的類型分 × 時間權重加總，再加上 5 × 案件數²，最高 100 分。</Text>
          <Text style={styles.label}>類型分數</Text><Text style={styles.body}>勞基法、就業服務、就業促進各 10 分。性別平等、職災保險各 15 分。職業安全衛生 20 分。</Text>
          <Text style={styles.label}>時間權重</Text><Text style={styles.body}>處分後 0–365 天 ×1、366–1,095 天 ×0.7、其他或日期不詳 ×0.4。</Text>
          <Text style={styles.label}>去重</Text><Text style={styles.body}>依處分字號去重。缺少字號時，依類型、日期、法條及內容比對。同一案件取最高的加權分。</Text>
          <Text style={styles.label}>分級門檻</Text><Text style={styles.body}>低：未滿 30 分。中：30 至未滿 60 分。高：60 分以上。</Text>
        </View>
      )}
    </View>
  );
  const questionPanel = (
    <View style={styles.report}>
      <Text accessibilityRole='header' style={styles.heading}>💬 用 AI 看懂裁罰</Text>
      <Text style={styles.body}>可以問公告寫了什麼、哪條規定與這件事有關，或公告有沒有寫罰鍰金額。</Text>
      <TextInput
        accessibilityLabel='輸入你想詢問的內容'
        multiline
        maxLength={500}
        placeholder='例如：公告有寫罰了多少錢嗎？'
        onChangeText={setAdvicePrompt}
        style={styles.promptInput}
        value={advicePrompt}
      />
      <Pressable accessibilityRole='button' onPress={() => setAdvicePrompt(defaultAdvicePrompt)}><Text style={styles.characterLink}>問「為什麼被罰？」</Text></Pressable>
      <Pressable accessibilityRole='button' disabled={loading} onPress={() => void analyze()} style={[styles.button, loading && styles.disabled]}><Text style={styles.buttonText}>{loading ? (reply ? 'AI 回答中…' : '正在讀取裁罰紀錄…') : '送出提問'}</Text></Pressable>
      {reply && (
        <View style={styles.reply} accessibilityLiveRegion='polite'>
          <Text style={styles.label}>你的問題</Text>
          <Text style={styles.body}>{reply.question}</Text>
          <Text style={styles.label}>AI 回答</Text>
          <Text style={styles.body}>{loading ? '正在回答…' : reply.answer || error || '暫無回答。'}</Text>
          {!!reply.sources?.length && (
            <View style={styles.field}>
              <Text style={styles.label}>引用的候選裁罰紀錄</Text>
              {reply.sources.map(source => (
                <View key={source.reference} style={styles.field}>
                  <Text style={styles.label}>紀錄 {source.reference} · {[source.date, source.number].filter(Boolean).join(' · ') || '處分日期及字號未提供'}</Text>
                  {!!source.law && <Text style={styles.body}>{source.law}</Text>}
                  {!!source.content && <Text style={styles.body}>{source.content}</Text>}
                  {source.article_notes?.map(note => (
                    <Pressable key={note.url} accessibilityRole='link' onPress={() => void Linking.openURL(note.url)}>
                      <Text style={styles.characterLink}>查閱{note.title}原文</Text>
                    </Pressable>
                  ))}
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps='handled'>
        <View style={styles.header}><Text style={styles.brand}>Work Safe <Text style={styles.brandSub}>雇主雷達</Text></Text><Link href='/character' style={styles.characterLink}>選擇調查員</Link></View>
        {!initialCompany && (
          <View style={styles.searchRow}>
            <TextInput accessibilityLabel='公司名稱' onChangeText={setInput} onSubmitEditing={() => void submit()} placeholder='輸入公司名稱，例如：全家便利商店股份有限公司' returnKeyType='search' style={styles.input} value={input} />
            <Pressable accessibilityRole='button' disabled={!input.trim() || !canLoadMap} onPress={() => void submit()} style={[styles.button, (!input.trim() || !canLoadMap) && styles.disabled]}><Text style={styles.buttonText}>查詢公司</Text></Pressable>
            {(!!keyword || !!company || candidates.length > 0) && (<Pressable accessibilityRole='button' onPress={() => { activeRequest.current?.abort(); setInput(''); setKeyword(''); setCandidates([]); setCompany(''); setFocusAddr(''); setMapNonce(0); setAnalysis(undefined); setError(''); setLoading(false); }} style={styles.reset}><Text style={styles.characterLink}>清除</Text></Pressable>)}
          </View>
        )}
        {!!initialCompany && <Link href='/search' style={styles.characterLink}>← 返回查詢地圖</Link>}
        {!!company && <View style={styles.results}>
          <Text accessibilityRole="header" style={styles.heading}>{company}</Text>
          {!!error && <Text accessibilityRole="alert" style={styles.body}>{error}</Text>}
          {summaryCard}
          {!!analysis?.warning && <Text accessibilityRole="alert" style={styles.body}>{analysis.warning}</Text>}
          {!!advice && !!analysis?.record_count && (
            <View style={styles.report}>
              <Text accessibilityRole="header" style={styles.heading}>✅ 面試前可以確認</Text>
              {advice.split(/(?=候選紀錄涉及)/).map((line) => <Text key={line} style={styles.body}>• {line.replace(/^候選紀錄涉及/, '').trim()}</Text>)}
            </View>
          )}
          {!analysis && loading && <Text style={styles.body}>正在查詢公告…</Text>}
          {analysis?.status === 'no_records' && <Text style={styles.body}>{analysis.analysis.summary}</Text>}
          {!!analysis?.penalty_cases?.length && <CaseList key={company} company={company} cases={analysis.penalty_cases} />}
          {questionPanel}
        </View>}
        {(!keyword || !!company) && mapView}
        {!!company && (
          <View style={styles.addrCard}>
            <Text style={styles.label}>候選登記地址（實際違規地點待核對）</Text>
            {activeAddress ? (
              <View style={styles.addrRow}>
                <Pressable accessibilityRole='button' onPress={() => jumpToAddress(activeAddress)} style={styles.addrPress}>
                  <Text style={styles.addrText}>{activeAddress}</Text>
                </Pressable>
                <Pressable accessibilityRole='button' onPress={() => jumpToAddress(activeAddress)} style={styles.addrBtn}>
                  <Text style={styles.addrBtnText}>定位到地圖</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.body}>{loading ? '正在查詢公司地址…' : '目前沒有可顯示的候選登記地址。'}</Text>
            )}
          </View>
        )}
        {loading && !company && <ActivityIndicator accessibilityLabel='正在搜尋公司名單' />}
        {!!error && !company && <Text accessibilityRole='alert' style={styles.body}>{error}</Text>}
        {!initialCompany && !!keyword && !company && !loading && !error && (
          <View style={styles.candidateBox}>
            <Text style={styles.label}>「{keyword}」搜尋結果（請選擇公司）</Text>
            {candidates.length > 0 && !candidates.some((c) => c.includes(keyword)) && <Text style={styles.meta}>裁罰公告使用公司登記名稱，可能與店名不同。</Text>}
            {candidates.length > 0 ? candidates.map(item => (<Pressable key={item} accessibilityRole='button' onPress={() => void selectCompany(item)} style={styles.candidateItem}><Text style={styles.candidateText}>{item}</Text></Pressable>)) : <Text style={styles.body}>查無紀錄。公告使用公司登記名稱而非店名，可查看發票或收據上的公司名稱再試一次。</Text>}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#ffffff' },
  container: { padding: 16, gap: 12, maxWidth: 760, width: '100%', alignSelf: 'center' },
  summaryCard: { padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#d9d6f2', backgroundColor: '#f3f1fb', gap: 8 },
  meta: { fontSize: 13, color: '#64748b', lineHeight: 19 },
  caseTitle: { fontSize: 16, fontWeight: '700', color: '#111827', lineHeight: 25 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { fontSize: 22, fontWeight: '800', color: '#111827' },
  brandSub: { fontSize: 15, fontWeight: '600', color: '#475569' },
  characterLink: { color: '#3c3784', fontWeight: '700', fontSize: 14 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, backgroundColor: '#fff' },
  reset: { paddingHorizontal: 6, paddingVertical: 8 },
  addrCard: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc', gap: 6 },
  addrRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  addrPress: { flex: 1 },
  addrText: { fontSize: 14, fontWeight: '700', color: '#1e293b', textDecorationLine: 'underline' },
  addrBtn: { backgroundColor: '#3c3784', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  addrBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  candidateBox: { padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f8fafc', gap: 8 },
  candidateItem: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#cbd5e1' },
  candidateText: { fontSize: 15, fontWeight: '700', color: '#1e293b' },
  results: { gap: 12 },
  reply: { padding: 14, gap: 6, backgroundColor: '#f3f1fb', borderRadius: 10 },
  heading: { fontSize: 20, fontWeight: '800', color: '#111827' },
  body: { fontSize: 16, color: '#334155', lineHeight: 26 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  score: { fontSize: 44, fontWeight: '900' },
  scoreTotal: { fontSize: 16, fontWeight: '700', color: '#64748b' },
  level: { color: '#fff', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, fontWeight: '800', overflow: 'hidden' },
  scoreTrack: { height: 10, borderRadius: 999, backgroundColor: '#e2e8f0', overflow: 'hidden' },
  methodButton: { alignSelf: 'flex-start', paddingVertical: 4 },
  field: { gap: 4 },
  label: { fontSize: 14, fontWeight: '700', color: '#1e293b' },
  promptInput: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, padding: 10, fontSize: 14, minHeight: 68, backgroundColor: '#fff', textAlignVertical: 'top' },
  button: { alignSelf: 'flex-start', backgroundColor: '#3c3784', paddingHorizontal: 16, paddingVertical: 11, borderRadius: 10 },
  disabled: { opacity: 0.45 },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  report: { padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#fff', gap: 10 },
});
