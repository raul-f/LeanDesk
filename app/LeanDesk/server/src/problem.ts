export const problem = (status: number, message: string) =>
  Object.assign(new Error(message), { status })
