import * as winston from 'winston';
import { utilities as nestWinstonModuleUtilities } from 'nest-winston';

const { combine, timestamp, errors, json, colorize } = winston.format;

const isPretty = process.env.LOG_PRETTY_PRINT === 'true';
const isTest = process.env.NODE_ENV === 'test';
const logLevel = process.env.LOG_LEVEL ?? 'info';

export const winstonConfig: winston.LoggerOptions = {
  level: isTest ? 'error' : logLevel,
  silent: isTest,
  format: combine(
    errors({ stack: true }),
    timestamp({ format: 'YYYY-MM-DDTHH:mm:ss.sssZ' }),
    isPretty
      ? combine(
          colorize({ all: true }),
          nestWinstonModuleUtilities.format.nestLike('GRC', {
            prettyPrint: true,
            colors: true,
          }),
        )
      : json(),
  ),
  transports: [
    new winston.transports.Console({
      stderrLevels: ['error'],
    }),
  ],
  exitOnError: false,
};
