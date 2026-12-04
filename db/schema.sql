CREATE TABLE IF NOT EXISTS orders (
    order_id      VARCHAR(64)    PRIMARY KEY,
    customer_id   VARCHAR(64)    NOT NULL,
    order_date    TIMESTAMPTZ    NOT NULL,
    order_amount  NUMERIC(14, 2) NOT NULL CHECK (order_amount >= 0),
    status        VARCHAR(32)    NOT NULL,
    created_at    TIMESTAMPTZ    NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_customer_date
    ON orders (customer_id, order_date DESC, order_id);
