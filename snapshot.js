/**
 * dsh-desk-kit · 快照
 *
 * 浏览器半侧轮询看到的那一份完整视图。只读:不落盘、不改内存,
 * 结构(DOM 契约)一旦变了前端就要跟着改,所以单独一个文件记着。
 */
import { localYmd } from './time.js'

export const snapshot = {
  snapshot(now = new Date()) {
    const rawFiles = this.data.files || []
    const files = []
    const fileCounts = { note: 0, reminder: 0, link: 0, prompt: 0, secret: 0, bytes: 0 }
    for (let i = 0; i < rawFiles.length; i++) {
      const f = rawFiles[i]
      if (!f.secret) files.push({ ...f })
      else fileCounts.secret++
      if (f.kind === 'note') fileCounts.note++
      else if (f.kind === 'reminder') fileCounts.reminder++
      else if (f.kind === 'link') fileCounts.link++
      else if (f.kind === 'prompt') fileCounts.prompt++
      fileCounts.bytes += f.size || 0
    }
    let notesArchivedCount = 0
    for (let i = 0; i < this.data.notes.length; i++) {
      if (this.data.notes[i].archived) notesArchivedCount++
    }
    return {
      now: now.getTime(),
      today: localYmd(now),
      // 快照带上归档项:面板「看归档」直接用同一份数据过滤,否则切过去是空列表
      // 一次性给全(含已完成、垃圾箱),界面切 chip 就不用再请求
      notes: this.listNotes({ view: 'all', includeArchived: true }).concat(this.listNotes({ view: 'trash' })),
      noteCounts: this.noteCounts(),
      notesArchivedCount,
      reminders: this.todayView(now),
      alerts: this.pendingAlerts(),
      reminderCounts: this.reminderCounts(),
      trashedReminders: this.data.reminders
        .filter((r) => (r.deletedAt || 0) > 0)
        .map((r) => ({ id: r.id, title: r.title, time: r.time, url: r.url, deletedAt: r.deletedAt, annual: r.annual, lunar: r.lunar })),
      links: this.listLinks(),
      trashedLinks: this.listLinks('trash').map((l) => ({ id: l.id, title: l.title, url: l.url, group: l.group, deletedAt: l.deletedAt })),
      linkGroups: this.linkGroups(),
      linkCounts: this.linkCounts(),
      prompts: this.listPrompts(),
      trashedPrompts: this.listPrompts('trash').map((p) => ({
        id: p.id, title: p.title, summary: p.summary, category: p.category, model: p.model, deletedAt: p.deletedAt,
      })),
      promptCategories: this.promptCategories(),
      promptCounts: this.promptCounts(),
      apiProviders: this.listApiProviders(),
      apiKeyStats: this.apiKeyStats(),
      // 附件元信息(名字/大小/宽高):保险库名下的不在这里露面,要看请先 reveal
      files,
      fileCounts,
      // 垃圾箱到期表:每条还有几天被自动清掉(0 天 = 已经到期,下次清理就没)
      trash: this.trashEntries(now.getTime()),
      trashKeepDays: Number(this.data.settings.trashKeepDays ?? 30),
      lastSweepAt: this.data.settings.lastSweepAt || 0,
      secrets: this.listSecrets(),
      settings: this.data.settings,
      root: this.root,
    }
  }
}
