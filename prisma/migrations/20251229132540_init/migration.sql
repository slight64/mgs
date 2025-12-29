-- CreateEnum
CREATE TYPE "Marketplace" AS ENUM ('WB', 'OZON', 'YM');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('SALE', 'CANCEL', 'RETURN');

-- CreateEnum
CREATE TYPE "PushStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');
