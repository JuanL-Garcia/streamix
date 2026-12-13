import type { PrivateRequest } from '../auth/types/privateRequest.types'
export type UploadState = 'queued' | 'uploading' | 'confirming' | 'done' | 'failed' | 'cancelled'
export type UploadTask = { id: string; publicId: string; title: string; fileName: string; state: UploadState; progress: number | null }
type Input = { publicId: string; title: string; file: File }
/** File references stay browser-owned. A route/modal never owns the transfer. */
export class UploadQueue {
  private tasks: UploadTask[] = []
  private files = new Map<string, File>()
  private listeners = new Set<() => void>()
  private active: { id: string; controller: AbortController } | null = null
  private request: () => PrivateRequest
  constructor(request: () => PrivateRequest) { this.request = request }
  setRequest(request: () => PrivateRequest) { this.request = request }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  getSnapshot = () => this.tasks
  private update(id: string, change: Partial<UploadTask>) {
    this.tasks = this.tasks.map(task => task.id === id ? { ...task, ...change } : task)
    this.listeners.forEach(listener => listener())
  }
  enqueue(input: Input) {
    if (this.tasks.some(task => task.publicId === input.publicId && ['queued', 'uploading', 'confirming'].includes(task.state))) throw new Error('Upload already queued')
    const id = crypto.randomUUID()
    this.files.set(id, input.file)
    this.tasks = [...this.tasks, { id, publicId: input.publicId, title: input.title, fileName: input.file.name, state: 'queued', progress: 0 }]
    this.listeners.forEach(listener => listener()); void this.pump()
    return id
  }
  cancel(id: string) {
    if (!this.tasks.some(task => task.id === id && ['queued', 'uploading', 'confirming'].includes(task.state))) return
    if (this.active?.id === id) this.active.controller.abort()
    this.files.delete(id); this.update(id, { state: 'cancelled' })
  }
  dismiss(id: string) {
    if (this.tasks.some(task => task.id === id && ['queued', 'uploading', 'confirming'].includes(task.state))) return
    this.files.delete(id); this.tasks = this.tasks.filter(task => task.id !== id); this.listeners.forEach(listener => listener())
  }
  retry(id: string) {
    if (!this.files.has(id) || !this.tasks.some(task => task.id === id && task.state === 'failed')) return
    this.update(id, { state: 'queued', progress: 0 }); void this.pump()
  }
  reset() { this.active?.controller.abort(); this.files.clear(); this.tasks = []; this.listeners.forEach(listener => listener()) }
  private async pump() {
    if (this.active) return
    const task = this.tasks.find(task => task.state === 'queued')
    if (!task) return
    const file = this.files.get(task.id)
    if (!file) return
    const controller = new AbortController()
    this.active = { id: task.id, controller }; this.update(task.id, { state: 'uploading' })
    try {
      const body = new FormData(); body.append('file', file)
      const result = await this.request()<{ data: { publicId: string; videoPublicId: string } }>('/api/videos/public/' + task.publicId + '/sources', {
        method: 'POST', body, signal: controller.signal,
        onUploadProgress: (loaded, total) => {
          if (controller.signal.aborted) return
          const ratio = total !== null && total > 0 ? loaded / total : null
          this.update(task.id, { state: ratio !== null && ratio >= 1 ? 'confirming' : 'uploading', progress: ratio === null ? null : Math.min(99, Math.floor(ratio * 100)) })
        },
      })
      if (controller.signal.aborted) return
      if (result.status !== 201 || result.data?.data.videoPublicId !== task.publicId || typeof result.data.data.publicId !== 'string') throw new Error('Invalid upload response')
      this.files.delete(task.id); this.update(task.id, { state: 'done', progress: 100 })
    } catch { if (!controller.signal.aborted) this.update(task.id, { state: 'failed' }) }
    finally { if (this.active?.id === task.id) this.active = null; void this.pump() }
  }
}
