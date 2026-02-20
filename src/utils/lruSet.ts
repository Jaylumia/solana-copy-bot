/**
 * LRU (Least Recently Used) Set implementation
 * Prevents memory leaks by automatically removing old entries when max size is reached
 */
export class LRUSet<T> {
  private set: Set<T>;
  private maxSize: number;
  private accessOrder: T[] = [];

  constructor(maxSize: number = 1000) {
    this.set = new Set();
    this.maxSize = maxSize;
  }

  add(value: T): boolean {
    if (this.set.has(value)) {
      this.updateAccess(value);
      return false;
    }

    if (this.set.size >= this.maxSize) {
      const oldest = this.accessOrder.shift();
      if (oldest !== undefined) {
        this.set.delete(oldest);
      }
    }

    this.set.add(value);
    this.accessOrder.push(value);
    return true;
  }

  has(value: T): boolean {
    if (this.set.has(value)) {
      this.updateAccess(value);
      return true;
    }
    return false;
  }

  delete(value: T): boolean {
    const index = this.accessOrder.indexOf(value);
    if (index > -1) {
      this.accessOrder.splice(index, 1);
    }
    return this.set.delete(value);
  }

  clear(): void {
    this.set.clear();
    this.accessOrder = [];
  }

  get size(): number {
    return this.set.size;
  }

  private updateAccess(value: T): void {
    const index = this.accessOrder.indexOf(value);
    if (index > -1) {
      this.accessOrder.splice(index, 1);
      this.accessOrder.push(value);
    }
  }
}
