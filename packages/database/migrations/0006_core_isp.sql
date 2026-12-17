-- Núcleo ISP: tablas reales por empresa en lugar del documento único `tenant_app_data`.
-- `tenant_app_data` no se modifica ni se borra: queda como archivo de los datos anteriores.
DROP TABLE `agents`;--> statement-breakpoint
DROP TABLE `devices`;--> statement-breakpoint
DROP TABLE `network_sites`;--> statement-breakpoint
ALTER TABLE `tenants` ADD `phone` text;--> statement-breakpoint
ALTER TABLE `tenants` ADD `address` text;--> statement-breakpoint
ALTER TABLE `tenants` ADD `tax_id` text;--> statement-breakpoint
CREATE TABLE `plans` (
	`tenant_id` text NOT NULL,
	`id` text NOT NULL,
	`name` text NOT NULL,
	`down_mbps` real NOT NULL,
	`up_mbps` real NOT NULL,
	`price_cents` integer NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `id`),
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `customers` (
	`tenant_id` text NOT NULL,
	`id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`address` text,
	`reference` text,
	`lat` real,
	`lng` real,
	`plan_id` text,
	`cut_day` integer DEFAULT 5 NOT NULL,
	`status` text DEFAULT 'activo' NOT NULL,
	`cut_at` text,
	`notes` text,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `id`),
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`plan_id`) REFERENCES `plans`(`tenant_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `customers_status_check` CHECK(`status` IN ('activo', 'cortado')),
	CONSTRAINT `customers_cut_day_check` CHECK(`cut_day` BETWEEN 1 AND 31)
);
--> statement-breakpoint
CREATE INDEX `customers_tenant_status` ON `customers` (`tenant_id`,`status`);--> statement-breakpoint
CREATE INDEX `customers_tenant_plan` ON `customers` (`tenant_id`,`plan_id`);--> statement-breakpoint
CREATE TABLE `invoices` (
	`tenant_id` text NOT NULL,
	`id` text NOT NULL,
	`customer_id` text NOT NULL,
	`period` text NOT NULL,
	`concept` text,
	`amount_cents` integer NOT NULL,
	`paid_cents` integer DEFAULT 0 NOT NULL,
	`due_date` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `id`),
	FOREIGN KEY (`tenant_id`,`customer_id`) REFERENCES `customers`(`tenant_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `invoices_amount_check` CHECK(`amount_cents` > 0 AND `paid_cents` BETWEEN 0 AND `amount_cents`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invoices_monthly_unique` ON `invoices` (`tenant_id`,`customer_id`,`period`) WHERE `concept` IS NULL;--> statement-breakpoint
CREATE INDEX `invoices_tenant_customer` ON `invoices` (`tenant_id`,`customer_id`);--> statement-breakpoint
CREATE INDEX `invoices_tenant_period` ON `invoices` (`tenant_id`,`period`);--> statement-breakpoint
CREATE INDEX `invoices_open` ON `invoices` (`tenant_id`,`customer_id`,`due_date`) WHERE `paid_cents` < `amount_cents`;--> statement-breakpoint
CREATE TABLE `payments` (
	`tenant_id` text NOT NULL,
	`id` text NOT NULL,
	`receipt_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`invoice_id` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`method` text NOT NULL,
	`date` text NOT NULL,
	`user_name` text,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `id`),
	FOREIGN KEY (`tenant_id`,`customer_id`) REFERENCES `customers`(`tenant_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`invoice_id`) REFERENCES `invoices`(`tenant_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `payments_amount_check` CHECK(`amount_cents` > 0)
);
--> statement-breakpoint
CREATE INDEX `payments_tenant_date` ON `payments` (`tenant_id`,`date`);--> statement-breakpoint
CREATE INDEX `payments_tenant_invoice` ON `payments` (`tenant_id`,`invoice_id`);--> statement-breakpoint
CREATE INDEX `payments_tenant_customer` ON `payments` (`tenant_id`,`customer_id`);--> statement-breakpoint
CREATE INDEX `payments_tenant_receipt` ON `payments` (`tenant_id`,`receipt_id`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`tenant_id` text NOT NULL,
	`id` text NOT NULL,
	`customer_id` text,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`status` text DEFAULT 'pendiente' NOT NULL,
	`due_date` text NOT NULL,
	`assignee` text,
	`completed_at` text,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `id`),
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`,`customer_id`) REFERENCES `customers`(`tenant_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `tasks_status_check` CHECK(`status` IN ('pendiente', 'en_proceso', 'completada')),
	CONSTRAINT `tasks_kind_check` CHECK(`kind` IN ('instalacion', 'soporte', 'otra'))
);
--> statement-breakpoint
CREATE INDEX `tasks_tenant_status_due` ON `tasks` (`tenant_id`,`status`,`due_date`);--> statement-breakpoint
CREATE INDEX `tasks_tenant_customer` ON `tasks` (`tenant_id`,`customer_id`);--> statement-breakpoint

-- ---------- Copia de los datos anteriores ----------
-- Un registro que no encaje detiene la migración completa en vez de perderse en silencio.
INSERT INTO `plans` (`tenant_id`, `id`, `name`, `down_mbps`, `up_mbps`, `price_cents`, `created_at`)
SELECT t.tenant_id, j.value ->> '$.id', j.value ->> '$.name', COALESCE(j.value ->> '$.downMbps', 0), COALESCE(j.value ->> '$.upMbps', 0),
	CAST(ROUND(COALESCE(j.value ->> '$.price', 0) * 100) AS INTEGER), CAST(strftime('%s', 'now') AS INTEGER)
FROM `tenant_app_data` t, json_each(t.payload, '$.plans') j;--> statement-breakpoint

-- "pendiente" (contratado sin instalar) pasa a cortado, para no facturarle todavía, y se anota.
-- Los datos que ya no tienen campo propio quedan escritos en las notas del cliente.
INSERT INTO `customers` (`tenant_id`, `id`, `code`, `name`, `phone`, `address`, `reference`, `lat`, `lng`, `plan_id`, `cut_day`, `status`, `cut_at`, `notes`, `created_at`)
SELECT t.tenant_id, j.value ->> '$.id', j.value ->> '$.code', j.value ->> '$.name', j.value ->> '$.phone',
	NULLIF(rtrim(COALESCE(NULLIF(j.value ->> '$.address', '') || ', ', '') || COALESCE(NULLIF(j.value ->> '$.sector', '') || ', ', '') || COALESCE(j.value ->> '$.city', ''), ', '), ''),
	NULLIF(j.value ->> '$.reference', ''), j.value ->> '$.lat', j.value ->> '$.lng',
	(SELECT p.id FROM `plans` p WHERE p.tenant_id = t.tenant_id AND p.id = j.value ->> '$.planId'),
	COALESCE(CAST(NULLIF(substr(j.value ->> '$.nextCutDate', 9, 2), '') AS INTEGER), 5),
	CASE j.value ->> '$.status' WHEN 'activo' THEN 'activo' ELSE 'cortado' END,
	CASE j.value ->> '$.status' WHEN 'suspendido' THEN (SELECT MAX(substr(e.value ->> '$.date', 1, 10)) FROM json_each(t.payload, '$.cutEvents') e WHERE e.value ->> '$.customerId' = j.value ->> '$.id' AND e.value ->> '$.type' = 'suspension') END,
	NULLIF(rtrim(
		CASE j.value ->> '$.status' WHEN 'pendiente' THEN 'Pendiente de instalación' || char(10) ELSE '' END
		|| COALESCE('Cédula/RUC: ' || NULLIF(j.value ->> '$.identification', '') || char(10), '')
		|| COALESCE('Correo: ' || NULLIF(j.value ->> '$.email', '') || char(10), '')
		|| COALESCE('Etiquetas: ' || (SELECT group_concat(g.value, ', ') FROM json_each(j.value, '$.tags') g) || char(10), '')
		|| COALESCE((SELECT group_concat('Conexión: ' || COALESCE(s.value ->> '$.type', '')
			|| COALESCE(' · IP ' || NULLIF(s.value ->> '$.ip', ''), '') || COALESCE(' · ONU ' || NULLIF(s.value ->> '$.onu', ''), '')
			|| COALESCE(' · serie ' || NULLIF(s.value ->> '$.serial', ''), '') || COALESCE(' · MAC ' || NULLIF(s.value ->> '$.mac', ''), '')
			|| COALESCE(' · PPPoE ' || NULLIF(s.value ->> '$.pppoeUser', ''), '') || COALESCE(' · puerto ' || NULLIF(s.value ->> '$.port', ''), '')
			|| COALESCE(' · router ' || NULLIF(s.value ->> '$.routerModel', ''), ''), char(10))
			FROM json_each(t.payload, '$.services') s WHERE s.value ->> '$.customerId' = j.value ->> '$.id') || char(10), '')
		|| COALESCE((SELECT group_concat(substr(n.value ->> '$.createdAt', 1, 10) || ' · ' || COALESCE(n.value ->> '$.author', '') || ': ' || (n.value ->> '$.text'), char(10))
			FROM json_each(t.payload, '$.customerNotes') n WHERE n.value ->> '$.customerId' = j.value ->> '$.id'), '')
	, char(10)), ''),
	CAST(strftime('%s', 'now') AS INTEGER)
FROM `tenant_app_data` t, json_each(t.payload, '$.customers') j;--> statement-breakpoint

INSERT INTO `invoices` (`tenant_id`, `id`, `customer_id`, `period`, `concept`, `amount_cents`, `paid_cents`, `due_date`, `created_at`)
SELECT tenant_id, id, customer_id, period, CASE WHEN concept IS NULL AND copy > 1 THEN 'Mensualidad repetida' ELSE concept END, amount_cents,
	CASE WHEN status = 'pagada' THEN amount_cents ELSE MIN(amount_cents, paid) END, due_date, CAST(strftime('%s', 'now') AS INTEGER)
FROM (
	SELECT t.tenant_id, i.value ->> '$.id' AS id, i.value ->> '$.customerId' AS customer_id, i.value ->> '$.period' AS period, NULLIF(i.value ->> '$.concept', '') AS concept,
		CAST(ROUND((i.value ->> '$.amount') * 100) AS INTEGER) AS amount_cents, i.value ->> '$.status' AS status,
		COALESCE(NULLIF(i.value ->> '$.dueDate', ''), (i.value ->> '$.period') || '-05') AS due_date,
		COALESCE((SELECT SUM(CAST(ROUND((p.value ->> '$.amount') * 100) AS INTEGER)) FROM json_each(t.payload, '$.payments') p WHERE p.value ->> '$.invoiceId' = i.value ->> '$.id'), 0) AS paid,
		ROW_NUMBER() OVER (PARTITION BY t.tenant_id, i.value ->> '$.customerId', i.value ->> '$.period', NULLIF(i.value ->> '$.concept', '') ORDER BY i.value ->> '$.id') AS copy
	FROM `tenant_app_data` t, json_each(t.payload, '$.invoices') i
);--> statement-breakpoint

INSERT INTO `payments` (`tenant_id`, `id`, `receipt_id`, `customer_id`, `invoice_id`, `amount_cents`, `method`, `date`, `user_name`, `created_at`)
SELECT t.tenant_id, j.value ->> '$.id', j.value ->> '$.id', j.value ->> '$.customerId', j.value ->> '$.invoiceId', CAST(ROUND((j.value ->> '$.amount') * 100) AS INTEGER),
	lower(j.value ->> '$.method'), substr(j.value ->> '$.date', 1, 10), j.value ->> '$.user', CAST(strftime('%s', 'now') AS INTEGER)
FROM `tenant_app_data` t, json_each(t.payload, '$.payments') j;--> statement-breakpoint

INSERT INTO `tasks` (`tenant_id`, `id`, `customer_id`, `kind`, `title`, `description`, `status`, `due_date`, `assignee`, `completed_at`, `created_at`)
SELECT t.tenant_id, j.value ->> '$.id', (SELECT c.id FROM `customers` c WHERE c.tenant_id = t.tenant_id AND c.id = j.value ->> '$.customerId'),
	CASE j.value ->> '$.category' WHEN 'instalacion' THEN 'instalacion' WHEN 'soporte' THEN 'soporte' WHEN 'mantenimiento' THEN 'soporte' ELSE 'otra' END,
	j.value ->> '$.title',
	NULLIF(trim(COALESCE(j.value ->> '$.description', '') || char(10) || COALESCE('Hora: ' || NULLIF(j.value ->> '$.dueTime', '') || char(10), '')
		|| CASE j.value ->> '$.priority' WHEN 'alta' THEN 'Prioridad alta' ELSE '' END, char(10)), ''),
	CASE j.value ->> '$.status' WHEN 'en_progreso' THEN 'en_proceso' ELSE j.value ->> '$.status' END,
	j.value ->> '$.dueDate', NULLIF(j.value ->> '$.assignee', ''),
	CASE j.value ->> '$.status' WHEN 'completada' THEN j.value ->> '$.dueDate' END, CAST(strftime('%s', 'now') AS INTEGER)
FROM `tenant_app_data` t, json_each(t.payload, '$.tasks') j;
