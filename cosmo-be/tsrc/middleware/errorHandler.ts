import { NextFunction, Request, Response } from "express";

type AppError = Error & {
  status?: number;
  statusCode?: number;
  code?: string;
  type?: string;
};

export function notFoundHandler(_req: Request, res: Response) {
  return res.status(404).json({
    message: "Route not found"
  });
}

export function errorHandler(err: AppError, _req: Request, res: Response, _next: NextFunction) {
  // Invalid JSON payload from express.json()
  if (err instanceof SyntaxError && err.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Invalid JSON payload" });
  }

  const status = err.statusCode || err.status || 500;
  const message = status >= 500 ? "Internal server error" : err.message || "Request failed";

  return res.status(status).json({
    message
  });
}
