export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly httpStatus: number,
    public readonly userMessage: string,
    public override readonly cause?: unknown,
  ) {
    super(userMessage)
    this.name = 'AppError'
  }
}
