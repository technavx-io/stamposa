-- Table ordering: menu, tables, per-table bills, orders and dish questions.
-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PLACED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TableBillStatus" AS ENUM ('OPEN', 'PAID');

-- AlterTable
ALTER TABLE "businesses" ADD COLUMN     "currency_code" VARCHAR(3) NOT NULL DEFAULT 'INR',
ADD COLUMN     "order_tax_bps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "ordering_enabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "menu_categories" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "menu_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "menu_items" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "category_id" TEXT,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(500),
    "price_minor" INTEGER NOT NULL,
    "is_veg" BOOLEAN,
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "is_recommended" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "menu_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dining_tables" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "label" VARCHAR(30) NOT NULL,
    "token" VARCHAR(40) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dining_tables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "table_bills" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "table_id" TEXT NOT NULL,
    "status" "TableBillStatus" NOT NULL DEFAULT 'OPEN',
    "open_key" TEXT,
    "tax_bps" INTEGER NOT NULL DEFAULT 0,
    "bill_requested_at" TIMESTAMP(3),
    "paid_at" TIMESTAMP(3),
    "payment_method" VARCHAR(20),
    "closed_by_name" VARCHAR(120),
    "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "table_bills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "bill_id" TEXT NOT NULL,
    "table_id" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'PLACED',
    "note" VARCHAR(200),
    "cancel_reason" VARCHAR(200),
    "handled_by_name" VARCHAR(120),
    "placed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accepted_at" TIMESTAMP(3),
    "ready_at" TIMESTAMP(3),
    "served_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "menu_item_id" TEXT,
    "name" VARCHAR(80) NOT NULL,
    "unit_price_minor" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "note" VARCHAR(120),

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dish_questions" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "table_id" TEXT NOT NULL,
    "bill_id" TEXT NOT NULL,
    "menu_item_id" TEXT,
    "question" VARCHAR(300) NOT NULL,
    "wants_staff" BOOLEAN NOT NULL DEFAULT false,
    "ai_answer" VARCHAR(1500),
    "ai_answered_at" TIMESTAMP(3),
    "staff_answer" VARCHAR(1000),
    "staff_answered_at" TIMESTAMP(3),
    "staff_name" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dish_questions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "menu_categories_business_id_sort_order_idx" ON "menu_categories"("business_id", "sort_order");

-- CreateIndex
CREATE INDEX "menu_items_business_id_category_id_sort_order_idx" ON "menu_items"("business_id", "category_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "dining_tables_token_key" ON "dining_tables"("token");

-- CreateIndex
CREATE UNIQUE INDEX "dining_tables_business_id_label_key" ON "dining_tables"("business_id", "label");

-- CreateIndex
CREATE UNIQUE INDEX "table_bills_open_key_key" ON "table_bills"("open_key");

-- CreateIndex
CREATE INDEX "table_bills_business_id_status_idx" ON "table_bills"("business_id", "status");

-- CreateIndex
CREATE INDEX "orders_business_id_status_placed_at_idx" ON "orders"("business_id", "status", "placed_at");

-- CreateIndex
CREATE UNIQUE INDEX "orders_bill_id_seq_key" ON "orders"("bill_id", "seq");

-- CreateIndex
CREATE INDEX "order_items_order_id_idx" ON "order_items"("order_id");

-- CreateIndex
CREATE INDEX "dish_questions_bill_id_created_at_idx" ON "dish_questions"("bill_id", "created_at");

-- CreateIndex
CREATE INDEX "dish_questions_business_id_staff_answered_at_idx" ON "dish_questions"("business_id", "staff_answered_at");

-- AddForeignKey
ALTER TABLE "menu_categories" ADD CONSTRAINT "menu_categories_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "menu_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dining_tables" ADD CONSTRAINT "dining_tables_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "table_bills" ADD CONSTRAINT "table_bills_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "table_bills" ADD CONSTRAINT "table_bills_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "dining_tables"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "table_bills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "dining_tables"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "menu_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dish_questions" ADD CONSTRAINT "dish_questions_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dish_questions" ADD CONSTRAINT "dish_questions_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "dining_tables"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dish_questions" ADD CONSTRAINT "dish_questions_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "table_bills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dish_questions" ADD CONSTRAINT "dish_questions_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "menu_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

