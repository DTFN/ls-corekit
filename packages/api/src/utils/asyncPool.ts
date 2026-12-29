export default class AsyncPool {
  private maxCount: number
  private executing: Set<Promise<unknown>>
  private queue: Array<() => void>

  constructor(maxCount = 5) {
    const count = Math.floor(Number(maxCount))
    this.maxCount = Number.isFinite(count) && count > 0 ? count : 1
    this.executing = new Set()
    this.queue = []
  }

  private runNext(): void {
    while (this.executing.size < this.maxCount && this.queue.length > 0) {
      const task = this.queue.shift()
      task?.()
    }
  }

  addAndExecute<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const wrappedTask = () => {
        const promise = Promise.resolve().then(task).then(resolve, reject)

        this.executing.add(promise)
        const onSettled = () => {
          this.executing.delete(promise)
          this.runNext()
        }
        promise.then(onSettled, onSettled)
      }

      this.queue.push(wrappedTask)
      this.runNext()
    })
  }
}
