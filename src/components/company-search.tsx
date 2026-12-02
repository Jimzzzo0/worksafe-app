import { Link } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import CompanyMap from '@/components/company-map';
const base = Platform.OS === 'web' ? '' : (process.env.EXPO_PUBLIC_WORKSAFE_URL ?? '').replace(/\/$/, '');
const aiEndpoint = base + '/api/analyze-company';
const canLoadMap = Platform.OS === 'web' || /^https?:\/\/[^\s/]+$/i.test(base);
const defaultAdvicePrompt = '如果我正在考慮這家公司，面試時有哪些值得先確認的事？';
const fields = [['summary', '摘要'], ['violation_types', '違規類型'], ['penalty_explanation', 'AI 白話解釋'], ['risk_analysis', '風險分析'], ['job_seeker_advice', '求職建議'], ['conclusion', '結論']] as const;
type PenaltyCase = {
  date?: string;
  number?: string;
  law?: string;
  content?: string;
  article_notes?: { title: string; summary: string; url: string }[];
};
type AnswerSource = PenaltyCase & { reference: number };
type Analysis = { status: 'success' | 'partial_success' | 'no_records' | 'record_advice'; record_count: number; risk?: { score: number; level: string; case_count: number } | null; records?: Record<string, unknown>[]; penalty_cases?: PenaltyCase[]; warning: string | null; answer?: { text: string; sources: AnswerSource[] } | null; analysis: Record<(typeof fields)[number][0], string>; };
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
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps='handled'>
        <View style={styles.header}><Text style={styles.brand}>Work Safe <Text style={styles.brandSub}>雇主雷達</Text></Text><Link href='/character' style={styles.characterLink}>選擇調查員</Link></View>
        {!initialCompany && (
          <View style={styles.searchRow}>
            <TextInput accessibilityLabel='公司名稱' onChangeText={setInput} onSubmitEditing={() => void submit()} placeholder='輸入公司名稱，例如：得勝者文教股份有限公司' returnKeyType='search' style={styles.input} value={input} />
            <Pressable accessibilityRole='button' disabled={!input.trim() || !canLoadMap} onPress={() => void submit()} style={[styles.button, (!input.trim() || !canLoadMap) && styles.disabled]}><Text style={styles.buttonText}>查詢公司</Text></Pressable>
            {(!!keyword || !!company || candidates.length > 0) && (<Pressable accessibilityRole='button' onPress={() => { activeRequest.current?.abort(); setInput(''); setKeyword(''); setCandidates([]); setCompany(''); setFocusAddr(''); setMapNonce(0); setAnalysis(undefined); setError(''); setLoading(false); }} style={styles.reset}><Text style={styles.characterLink}>清除</Text></Pressable>)}
          </View>
        )}
        {!!initialCompany && <Link href='/search' style={styles.characterLink}>← 返回查詢地圖</Link>}
        {(!keyword || !!company) && mapView}
        {!!company && (
          <View style={styles.addrCard}>
            <Text style={styles.label}>公司登記地址</Text>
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
              <Text style={styles.body}>{loading ? '正在查詢公司地址…' : '查無此公司的登記地址。'}</Text>
            )}
          </View>
        )}
        {loading && !company && <ActivityIndicator accessibilityLabel='正在搜尋公司名單' />}
        {!!error && !company && <Text accessibilityRole='alert' style={styles.body}>{error}</Text>}
        {!initialCompany && !!keyword && !company && !loading && (
          <View style={styles.candidateBox}>
            <Text style={styles.label}>「{keyword}」搜尋結果（請選擇公司）</Text>
            {candidates.length > 0 ? candidates.map(item => (<Pressable key={item} accessibilityRole='button' onPress={() => void selectCompany(item)} style={styles.candidateItem}><Text style={styles.candidateText}>{item}</Text></Pressable>)) : <Text style={styles.body}>查無符合的公司名稱，請輸入更完整的公司名稱。</Text>}
          </View>
        )}
        {!!company && (
          <View style={styles.results}>
            <Text accessibilityRole='header' style={styles.heading}>{company}</Text>
            {!!error && <Text accessibilityRole='alert' style={styles.body}>{error}</Text>}
            {(initialCompany || analysis) && (
              <View style={styles.riskPanel}>
                <Text accessibilityRole='header' style={styles.heading}>避雷指數</Text>
                <Text style={styles.body}>依公開裁罰紀錄計算 · 暫定分級</Text>
                {risk ? (<><View style={styles.scoreRow}><Text style={[styles.score, { color: riskColor }]}>{risk.score}<Text style={styles.scoreTotal}>／100</Text></Text><Text style={[styles.level, { backgroundColor: riskColor }]}>{risk.level}級</Text></View><View style={styles.scoreTrack}><View style={{ width: risk.score + '%', backgroundColor: riskColor, height: '100%' }} /></View><Text style={styles.body}>{risk.case_count} 筆去重案件</Text></>) : <Text style={styles.body}>{analysis ? '完整名稱沒有相符的案件，無法計分。' : error ? '暫時無法載入分數。' : '正在載入分數…'}</Text>}
                <View style={styles.riskMethod}>
                  <Text style={styles.body}>各案件的類型分 × 時間權重加總，再加上 5 × 案件數²，最高 100 分。</Text>
                  <Pressable accessibilityRole='button' accessibilityState={{ expanded: showRiskMethod }} onPress={() => setShowRiskMethod(v => !v)} style={styles.methodButton}><Text style={styles.characterLink}>{showRiskMethod ? '收合計算方式' : '查看計算方式與權重'}</Text></Pressable>
                  {showRiskMethod && (<View style={styles.field}><Text style={styles.label}>類型分數（暫定）</Text><Text style={styles.body}>勞基法、就業服務、就業促進各 10 分。性別平等、職災保險各 15 分。職業安全衛生 20 分。</Text><Text style={styles.label}>時間權重（暫定）</Text><Text style={styles.body}>處分後 0–365 天 ×1、366–1,095 天 ×0.7、其他或日期不詳 ×0.4。</Text><Text style={styles.label}>案件數與去重</Text><Text style={styles.body}>依處分字號去重。缺少字號時，依類型、日期、法條及內容比對。同一案件取最高的加權分。</Text>{risk && <Text style={styles.body}>這家公司有 {risk.case_count} 筆去重案件，案件數加分為 5 × {risk.case_count}² = {5 * risk.case_count ** 2} 分，之後與類型加權分相加，套用 100 分上限。</Text>}<Text style={styles.label}>分級門檻（暫定）</Text><Text style={styles.body}>低：未滿 30 分。中：30 分至未滿 60 分。高：60 至 100 分。</Text></View>)}
                </View>
              </View>
            )}
            <View style={styles.report}>
              <Text accessibilityRole='header' style={styles.heading}>向 AI 提問</Text>
              <TextInput
                accessibilityLabel='輸入你想詢問的內容'
                multiline
                maxLength={500}
                placeholder='例如：拿到錄取通知後，我該先確認哪些條件？'
                onChangeText={setAdvicePrompt}
                style={styles.promptInput}
                value={advicePrompt}
              />
              <Pressable accessibilityRole='button' onPress={() => setAdvicePrompt(defaultAdvicePrompt)}><Text style={styles.characterLink}>恢復預設提問</Text></Pressable>
              <Pressable accessibilityRole='button' disabled={loading} onPress={() => void analyze()} style={[styles.button, loading && styles.disabled]}><Text style={styles.buttonText}>{loading ? 'AI 分析中…' : '送出提問'}</Text></Pressable>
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
            {loading && <ActivityIndicator accessibilityLabel='正在分析公司紀錄' />}
            {!!analysis && (<View style={styles.report}><Text accessibilityRole='header' style={styles.heading}>{analysis.status === 'success' ? 'AI 分析' : '裁罰與求職建議'}</Text><Text style={styles.body}>本次查詢找到 {analysis.record_count} 筆候選裁罰紀錄。</Text>{!!analysis.warning && <Text accessibilityRole='alert' style={styles.body}>{analysis.warning}</Text>}{fields.filter(([key]) => analysis.analysis[key] && (analysis.status !== 'record_advice' || key === 'job_seeker_advice')).map(([key, label]) => (<View key={key} style={styles.field}><Text style={styles.label}>{label}</Text><Text style={styles.body}>{analysis.analysis[key]}</Text></View>))}</View>)}
            {!!analysis?.penalty_cases?.length && (
              <View style={styles.report}>
                <Text accessibilityRole='header' style={styles.heading}>裁罰法條與公告內容</Text>
                <Text style={styles.body}>條文說明供理解用，歷史案件以處分當時的法規版本為準。</Text>
                {analysis.penalty_cases.map((item, index) => (
                  <View key={index} style={styles.field}>
                    <Text style={styles.label}>{[item.date, item.number].filter(Boolean).join(' · ') || '處分日期及字號未提供'}</Text>
                    <Text style={styles.body}>裁罰引用法條：{item.law || '未提供'}</Text>
                    <Text style={styles.body}>公告所載事項：{item.content || '公告未提供具體案情。'}</Text>
                    {item.article_notes?.map(note => (
                      <View key={note.url} style={styles.field}>
                        <Text style={styles.body}>{note.title}：{note.summary}</Text>
                        <Pressable accessibilityRole='link' onPress={() => void Linking.openURL(note.url)}>
                          <Text style={styles.characterLink}>查閱{note.title}原文</Text>
                        </Pressable>
                      </View>
                    ))}
                    {!item.article_notes?.length && <Text style={styles.body}>目前沒有這筆法條的已核對說明。</Text>}
                  </View>
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#ffffff' },
  container: { padding: 16, gap: 12 },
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
  body: { fontSize: 15, color: '#334155', lineHeight: 22 },
  riskPanel: { padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f8fafc', gap: 8 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  score: { fontSize: 32, fontWeight: '900' },
  scoreTotal: { fontSize: 16, fontWeight: '700', color: '#64748b' },
  level: { color: '#fff', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, fontWeight: '800', overflow: 'hidden' },
  scoreTrack: { height: 10, borderRadius: 999, backgroundColor: '#e2e8f0', overflow: 'hidden' },
  riskMethod: { marginTop: 4, gap: 6 },
  methodButton: { alignSelf: 'flex-start', paddingVertical: 4 },
  field: { gap: 4 },
  label: { fontSize: 14, fontWeight: '700', color: '#1e293b' },
  promptInput: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, padding: 10, fontSize: 14, minHeight: 68, backgroundColor: '#fff', textAlignVertical: 'top' },
  button: { alignSelf: 'flex-start', backgroundColor: '#3c3784', paddingHorizontal: 16, paddingVertical: 11, borderRadius: 10 },
  disabled: { opacity: 0.45 },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  report: { padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#fff', gap: 10 },
});
