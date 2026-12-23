/** CueFlow panel locale dictionaries and key source. */

/** Locale namespace owned by the CueFlow panel. */
export const NS = 'cueFlow'

/** Simplified Chinese dictionary and key source. */
export const zh = {
  title: 'CueFlow',
  panel: 'CueFlow',
  description: 'Cue-Pro 会感知代码变化、理解编辑意图，推荐单个或多个连续相关变更点。',
  summary: '根据最新代码变更，预测到以下 {count} 个相关变更点',
  analyzing: '分析中…',
  refresh: '刷新',
  acceptAll: '采纳全部',
  accept: '采纳',
  reject: '拒绝',
  emptySummary: '暂无编辑建议，请先进行编码操作…',
  emptyList: '暂未获得变更流信息。',
  loadFailed: '无法读取工作区：{message}',
  step: '第 {index} / {total} 项',
  jumpNext: '跳转到下一个变更',
  jumpPrev: '跳转到上一个变更',
  processed: '已处理',
  pending: '待处理',
} satisfies Record<string, string>

/** CueFlow locale key union. */
export type CueFlowKey = keyof typeof zh

/** English dictionary, checked against the Chinese key set. */
export const en: Record<CueFlowKey, string> = {
  title: 'CueFlow',
  panel: 'CueFlow',
  description: 'Cue-Pro senses code changes, understands editing intent, and recommends single or multiple consecutive related change points.',
  summary: 'Based on the latest code updates, {count} relevant change point(s) are predicted below',
  analyzing: 'Analyzing…',
  refresh: 'Refresh',
  acceptAll: 'Accept all',
  accept: 'Accept',
  reject: 'Reject',
  emptySummary: 'No suggestions available, waiting for your coding…',
  emptyList: 'No changes-flow available yet',
  loadFailed: 'Could not read the workspace: {message}',
  step: 'Step {index} of {total}',
  jumpNext: 'Jump to next change',
  jumpPrev: 'Jump to previous change',
  processed: 'Processed',
  pending: 'Pending',
}

/** Japanese dictionary. */
export const ja: Record<CueFlowKey, string> = {
  title: 'CueFlow',
  panel: 'CueFlow',
  description: 'Cue-Pro はコードの変更を感知し、編集意図を理解して、単一または連続する関連変更点を提案します。',
  summary: '最新のコード変更に基づき、以下 {count} 個の関連変更点を予測しました',
  analyzing: '分析中…',
  refresh: '更新',
  acceptAll: 'すべて適用',
  accept: '適用',
  reject: '拒否',
  emptySummary: '編集候補はありません。まずコーディングしてください…',
  emptyList: '変更フローはまだありません',
  loadFailed: 'ワークスペースを読み込めませんでした: {message}',
  step: '{index} / {total} 項目',
  jumpNext: '次の変更へ',
  jumpPrev: '前の変更へ',
  processed: '処理済み',
  pending: '未処理',
}

/** Spanish dictionary. */
export const es: Record<CueFlowKey, string> = {
  title: 'CueFlow',
  panel: 'CueFlow',
  description: 'Cue-Pro detecta cambios en el código, comprende la intención de edición y recomienda uno o varios puntos de cambio relacionados y consecutivos.',
  summary: 'Según los últimos cambios en el código, se predicen {count} punto(s) de cambio relevante(s) a continuación',
  analyzing: 'Analizando…',
  refresh: 'Actualizar',
  acceptAll: 'Aceptar todo',
  accept: 'Aceptar',
  reject: 'Rechazar',
  emptySummary: 'No hay sugerencias disponibles, esperando a que programes…',
  emptyList: 'Aún no hay flujo de cambios',
  loadFailed: 'No se pudo leer el espacio de trabajo: {message}',
  step: 'Paso {index} de {total}',
  jumpNext: 'Ir al siguiente cambio',
  jumpPrev: 'Ir al cambio anterior',
  processed: 'Procesado',
  pending: 'Pendiente',
}

/** French dictionary. */
export const fr: Record<CueFlowKey, string> = {
  title: 'CueFlow',
  panel: 'CueFlow',
  description: 'Cue-Pro perçoit les modifications du code, comprend l’intention d’édition et recommande un ou plusieurs points de changement connexes consécutifs.',
  summary: 'D’après les dernières modifications du code, {count} point(s) de changement pertinent(s) sont prédits ci-dessous',
  analyzing: 'Analyse…',
  refresh: 'Actualiser',
  acceptAll: 'Tout accepter',
  accept: 'Accepter',
  reject: 'Rejeter',
  emptySummary: 'Aucune suggestion disponible, en attente de votre codage…',
  emptyList: 'Aucun flux de modifications disponible',
  loadFailed: 'Impossible de lire l’espace de travail : {message}',
  step: 'Étape {index} sur {total}',
  jumpNext: 'Aller au changement suivant',
  jumpPrev: 'Aller au changement précédent',
  processed: 'Traité',
  pending: 'En attente',
}

/** German dictionary. */
export const de: Record<CueFlowKey, string> = {
  title: 'CueFlow',
  panel: 'CueFlow',
  description: 'Cue-Pro erkennt Codeänderungen, versteht die Bearbeitungsabsicht und empfiehlt einen oder mehrere aufeinanderfolgende zusammenhängende Änderungspunkte.',
  summary: 'Basierend auf den neuesten Codeänderungen werden unten {count} relevante Änderungspunkte vorhergesagt',
  analyzing: 'Analysiere…',
  refresh: 'Aktualisieren',
  acceptAll: 'Alle übernehmen',
  accept: 'Übernehmen',
  reject: 'Ablehnen',
  emptySummary: 'Keine Vorschläge verfügbar, warte auf deinen Code…',
  emptyList: 'Noch kein Änderungsfluss verfügbar',
  loadFailed: 'Arbeitsbereich konnte nicht gelesen werden: {message}',
  step: 'Schritt {index} von {total}',
  jumpNext: 'Zum nächsten Änderungspunkt',
  jumpPrev: 'Zum vorherigen Änderungspunkt',
  processed: 'Verarbeitet',
  pending: 'Ausstehend',
}

/** Russian dictionary. */
export const ru: Record<CueFlowKey, string> = {
  title: 'CueFlow',
  panel: 'CueFlow',
  description: 'Cue-Pro отслеживает изменения кода, понимает намерение редактирования и рекомендует одну или несколько последовательных связанных точек изменения.',
  summary: 'На основе последних изменений кода ниже прогнозируется {count} релевантная точка изменения',
  analyzing: 'Анализ…',
  refresh: 'Обновить',
  acceptAll: 'Принять все',
  accept: 'Принять',
  reject: 'Отклонить',
  emptySummary: 'Подсказок нет, ожидание вашего кода…',
  emptyList: 'Поток изменений пока недоступен',
  loadFailed: 'Не удалось прочитать рабочую область: {message}',
  step: 'Шаг {index} из {total}',
  jumpNext: 'К следующему изменению',
  jumpPrev: 'К предыдущему изменению',
  processed: 'Обработано',
  pending: 'Ожидает',
}

/** Portuguese dictionary. */
export const pt: Record<CueFlowKey, string> = {
  title: 'CueFlow',
  panel: 'CueFlow',
  description: 'O Cue-Pro percebe alterações no código, entende a intenção de edição e recomenda um ou vários pontos de alteração consecutivos e relacionados.',
  summary: 'Com base nas atualizações mais recentes do código, {count} ponto(s) de alteração relevante(s) são previstos abaixo',
  analyzing: 'Analisando…',
  refresh: 'Atualizar',
  acceptAll: 'Aceitar tudo',
  accept: 'Aceitar',
  reject: 'Rejeitar',
  emptySummary: 'Nenhuma sugestão disponível, aguardando sua programação…',
  emptyList: 'Nenhum fluxo de alterações disponível ainda',
  loadFailed: 'Não foi possível ler o espaço de trabalho: {message}',
  step: 'Etapa {index} de {total}',
  jumpNext: 'Ir para a próxima alteração',
  jumpPrev: 'Ir para a alteração anterior',
  processed: 'Processado',
  pending: 'Pendente',
}
