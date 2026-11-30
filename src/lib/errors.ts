export class TobanError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "TobanError";
    this.status = status;
  }
}
