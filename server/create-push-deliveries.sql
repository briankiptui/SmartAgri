CREATE TABLE IF NOT EXISTS push_reminder_deliveries (
    id INT AUTO_INCREMENT PRIMARY KEY,
    reminder_id INT NOT NULL,
    subscription_id INT NOT NULL,
    sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY unique_reminder_subscription (reminder_id, subscription_id),
    CONSTRAINT fk_push_delivery_reminder
        FOREIGN KEY (reminder_id)
        REFERENCES activity_reminders(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_push_delivery_subscription
        FOREIGN KEY (subscription_id)
        REFERENCES push_subscriptions(id)
        ON DELETE CASCADE,
    INDEX idx_push_delivery_reminder (reminder_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
