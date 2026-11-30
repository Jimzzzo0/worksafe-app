import { Link } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import CompanyMap from '@/components/company-map';

const base = (process.env.EXPO_PUBLIC_WORKSAFE_URL ?? '').replace(/\/$/, '');
const canLoadMap = Platform.OS === 'web' || !!base;
const defaultAdvicePrompt = '根據候選裁罰資料，整理面試時可向雇主確認的工時、薪資、加班費與休假問題。';
const fields = [
  ['summary', '摘要'],
  ['violation_types', '違規類型'],
  ['penalty_explanation', 'AI 白話解釋'],
  ['risk_analysis', '風險分析'],
  ['job_seeker_advice', '求職建議'],
  ['conclusion', '結論'],
] as const;
type Analysis = {
  status: 'success' | 'partial_success' | 'no_records' | 'record_advice';
  record_count: number;
  risk?: { score: number; level: string; case_count: number } | null;
  penalty_cases?: { date: string | null; number: string | null; law: string | null; content: string | null }[];
  warning: string | null;
  analysis: Record<(typeof fields)[number][0], string>;
};

export default function SearchScreen({ initialCompany = '' }: { initialCompany?: string }) {
  const [input, setInput] = useState('');
  const [company, setCompany] = useState(initialCompany);
  const [advicePrompt, setAdvicePrompt] = useState(defaultAdvicePrompt);
  const [analysis, setAnalysis] = useState<Analysis>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showRiskMethod, setShowRiskMethod] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);

  useEffect(() => () => activeRequest.current?.abort(), []);

  useEffect(() => {
    if (!initialCompany || !canLoadMap) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    fetch(base + '/api/analyze-company', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ company_name: initialCompany, generate_ai: false }),
      signal: controller.signal,
    })
      .then(async response => {
        if (!response.ok) throw new Error();
        const result: Analysis = await response.json();
        if (!controller.signal.aborted) setAnalysis(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('無法載入公司資料，請稍後再試。');
      });
    return () => controller.abort();
  }, [initialCompany]);

  const submit = () => {
    const name = input.trim();
    if (!name || name === company) return;
    activeRequest.current?.abort();
    setCompany(name);
    setAnalysis(undefined);
    setError('');
    setLoading(false);
  };

  const analyze = async () => {
    if (loading || !company) return;
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    setError('');
    try {
      const response = await fetch(base + '/api/analyze-company', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ company_name: company, advice_prompt: advicePrompt.trim() || null }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('AI 查詢目前無法使用，請稍後再試。');
      const result: Analysis = await response.json();
      if (!controller.signal.aborted) setAnalysis(result);
    } catch (exception) {
      if (!controller.signal.aborted) {
        setError(exception instanceof Error ? exception.message : 'AI 查詢失敗。');
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const mapView = canLoadMap ? (
    <CompanyMap url={base + '/map?embed=1' + (company ? '&q=' + encodeURIComponent(company) : '')} />
  ) : (
    <Text style={styles.body}>手機版需設定 EXPO_PUBLIC_WORKSAFE_URL 才能連線。</Text>
  );
  const risk = analysis?.risk;
  const riskColor = risk?.level === '高' ? '#a52e3b' : risk?.level === '中' ? '#9b560b' : '#23704f';

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={styles.brand}>
          <Text accessibilityRole="header" style={styles.title}>Work Safe <Text style={styles.brandDetail}>雇主雷達</Text></Text>
          {initialCompany ? (
            <Link href="/" style={styles.characterLink}>回到裁罰地圖</Link>
          ) : (
            <Link href="/character" style={styles.characterLink}>選擇調查員</Link>
          )}
        </View>
        {!initialCompany && <View style={styles.toolbar}>
        <TextInput
          accessibilityLabel="公司名稱"
          placeholder="例如：得勝者文教股份有限公司"
          placeholderTextColor="#475569"
          returnKeyType="search"
          maxLength={66}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={submit}
          style={styles.input}
        />
        <Pressable accessibilityRole="button" disabled={!input.trim()} onPress={submit}
          style={[styles.button, !input.trim() && styles.disabled]}>
          <Text style={styles.buttonText}>查詢公司</Text>
        </Pressable>
        {company && <Pressable accessibilityRole="button" onPress={() => {
          activeRequest.current?.abort();
          setInput('');
          setCompany('');
          setAnalysis(undefined);
          setError('');
          setLoading(false);
        }} style={styles.reset}><Text style={styles.characterLink}>清除</Text></Pressable>}
        </View>}
        {!initialCompany && mapView}
        {company && canLoadMap && (
          <View style={styles.results}>
            <Text accessibilityRole="header" style={styles.heading}>{company}</Text>
            {(initialCompany || analysis) && (
              <View style={styles.riskPanel}>
                <Text accessibilityRole="header" style={styles.heading}>避雷指數</Text>
                <Text style={styles.body}>依公開裁罰紀錄計算 · 暫定分級</Text>
                {risk ? (
                  <>
                    <View style={styles.scoreRow}>
                      <Text style={[styles.score, { color: riskColor }]}>{risk.score}<Text style={styles.scoreTotal}>／100</Text></Text>
                      <Text style={[styles.level, { backgroundColor: riskColor }]}>{risk.level}級</Text>
                    </View>
                    <View style={styles.scoreTrack}>
                      <View style={{ width: `${risk.score}%`, backgroundColor: riskColor, height: '100%' }} />
                    </View>
                    <Text style={styles.body}>{risk.case_count} 筆去重案件</Text>
                  </>
                ) : (
                  <Text style={styles.body}>{analysis ? '完整名稱沒有相符的案件，無法計分。' : error ? '暫時無法載入分數。' : '正在載入分數…'}</Text>
                )}
                <View style={styles.riskMethod}>
                  <Text style={styles.body}>各案件的類型分 × 時間權重加總，再加上 5 × 案件數²，最高 100 分。</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: showRiskMethod }}
                    onPress={() => setShowRiskMethod(value => !value)}
                    style={styles.methodButton}
                  >
                    <Text style={styles.characterLink}>{showRiskMethod ? '收合計算方式' : '查看計算方式與權重'}</Text>
                  </Pressable>
                  {showRiskMethod && (
                    <View style={styles.field}>
                      <Text style={styles.label}>類型分數（暫定）</Text>
                      <Text style={styles.body}>勞基法、就業服務、就業促進各 10 分。性別平等、職災保險各 15 分。職業安全衛生 20 分。</Text>
                      <Text style={styles.label}>時間權重（暫定）</Text>
                      <Text style={styles.body}>處分後 0–365 天 ×1、366–1,095 天 ×0.7、其他或日期不詳 ×0.4。</Text>
                      <Text style={styles.label}>案件數與去重</Text>
                      <Text style={styles.body}>依處分字號去重。缺少字號時，依類型、日期、法條及內容比對。同一案件取最高的加權分。</Text>
                      {risk && <Text style={styles.body}>這家公司有 {risk.case_count} 筆去重案件，案件數加分為 5 × {risk.case_count}² = {5 * risk.case_count ** 2} 分，之後與類型加權分相加，套用 100 分上限。</Text>}
                      <Text style={styles.label}>分級門檻（暫定）</Text>
                      <Text style={styles.body}>低：未滿 30 分。中：30 分至未滿 60 分。高：60 至 100 分。</Text>
                    </View>
                  )}
                </View>
              </View>
            )}
            <View style={styles.field}>
              <Text style={styles.label}>AI 求職建議提問</Text>
              <TextInput
                accessibilityLabel="AI 求職建議提問"
                multiline
                maxLength={500}
                value={advicePrompt}
                onChangeText={setAdvicePrompt}
                style={styles.prompt}
              />
              <Pressable accessibilityRole="button" onPress={() => setAdvicePrompt(defaultAdvicePrompt)}>
                <Text style={styles.characterLink}>恢復預設提問</Text>
              </Pressable>
            </View>
                <Pressable accessibilityRole="button" disabled={loading} onPress={() => void analyze()}
                  style={[styles.button, loading && styles.disabled]}>
                  <Text style={styles.buttonText}>{loading ? 'AI 分析中…' : '產生 AI 分析'}</Text>
                </Pressable>
                {loading && <ActivityIndicator accessibilityLabel="正在分析公司紀錄" />}
                {!!error && <Text accessibilityRole="alert" style={styles.body}>{error}</Text>}
                {!!analysis && (
                  <View style={styles.report}>
                    <Text accessibilityRole="header" style={styles.heading}>{analysis.status === 'success' ? 'AI 分析' : '裁罰與求職建議'}</Text>
                    <Text style={styles.body}>本次查詢找到 {analysis.record_count} 筆候選裁罰紀錄。</Text>
                    {!!analysis.warning && <Text accessibilityRole="alert" style={styles.body}>{analysis.warning}</Text>}
                    {fields.filter(([key]) => analysis.analysis[key] && (analysis.status !== 'record_advice' || key === 'job_seeker_advice')).map(([key, label]) => (
                      <View key={key} style={styles.field}>
                        <Text style={styles.label}>{label}</Text>
                        <Text style={styles.body}>{analysis.analysis[key]}</Text>
                      </View>
                    ))}
                  </View>
                )}
                {!!analysis?.penalty_cases?.length && (
                  <View style={styles.report}>
                    <Text accessibilityRole="header" style={styles.heading}>裁罰公告所載內容</Text>
                    {analysis.penalty_cases.map((item, index) => (
                      <View key={index} style={styles.caseRow}>
                        <Text style={styles.label}>{item.date || '日期未提供'}{item.number ? ` · ${item.number}` : ''}</Text>
                        {!!item.law && <Text style={styles.body}>{item.law}</Text>}
                        <Text style={styles.body}>{item.content || '來源未提供具體違規內容。'}</Text>
                      </View>
                    ))}
                  </View>
                )}
          </View>
        )}
        {!!initialCompany && mapView}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  content: { gap: 12, paddingBottom: 14, width: '100%' },
  brand: { paddingHorizontal: 16, paddingTop: 12, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  toolbar: { paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 24, fontWeight: '800', color: '#111827' },
  brandDetail: { fontSize: 16, color: '#475569' },
  characterLink: { color: '#3c3784', fontWeight: '700', fontSize: 14 },
  reset: { paddingVertical: 12 },
  heading: { fontSize: 22, fontWeight: '800', color: '#111827' },
  riskPanel: { gap: 10, padding: 22, borderRadius: 18, borderWidth: 1, borderColor: '#c9c5e7', backgroundColor: '#f3f1fb' },
  riskMethod: { borderTopWidth: 1, borderTopColor: '#d9d5ed', paddingTop: 10, gap: 6 },
  methodButton: { alignSelf: 'flex-start', paddingVertical: 8 },
  scoreRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 },
  score: { fontSize: 60, fontWeight: '900' },
  scoreTotal: { fontSize: 24, color: '#475569' },
  level: { color: '#fff', fontSize: 17, fontWeight: '800', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 10 },
  scoreTrack: { height: 10, borderRadius: 6, overflow: 'hidden', backgroundColor: '#ddd9eb' },
  caseRow: { gap: 5, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#e2e8f0' },
  body: { fontSize: 16, lineHeight: 24, color: '#334155' },
  label: { fontSize: 16, fontWeight: '700', color: '#111827' },
  prompt: { minHeight: 80, borderWidth: 1, borderColor: '#94a3b8', borderRadius: 10, padding: 10, fontSize: 16, color: '#111827', textAlignVertical: 'top' },
  input: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: '#94a3b8', borderRadius: 10, padding: 10, fontSize: 16, color: '#111827' },
  button: { alignSelf: 'flex-start', backgroundColor: '#3c3784', paddingHorizontal: 14, paddingVertical: 11, borderRadius: 10 },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  disabled: { opacity: 0.55 },
  results: { gap: 14, paddingHorizontal: 16 },
  report: { gap: 12, padding: 16, borderWidth: 2, borderColor: '#111827', borderRadius: 12 },
  field: { gap: 4 },
});
