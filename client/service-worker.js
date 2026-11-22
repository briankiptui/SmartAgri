"use strict";

self.addEventListener("push", (event) => {
    let data = {
        title: "SmartAgri Reminder",
        body: "You have a scheduled farm activity.",
        url: "/farm-calendar.html"
    };

    if (event.data) {
        try {
            const rawData = event.data.text();

            try {
                data = { ...data, ...JSON.parse(rawData) };
            } catch {
                data.body = rawData;
            }
        } catch (error) {
            console.error("[SmartAgri Push] Could not read notification:", error);
        }
    }

    event.waitUntil(
        self.registration.showNotification(data.title, {
            body: data.body,
            icon: "/images/logo.png",
            badge: "/images/logo.png",
            data: {
                url: data.url || "/farm-calendar.html"
            }
        })
    );
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();

    const targetUrl =
        event.notification.data?.url || "/farm-calendar.html";

    event.waitUntil(
        clients.matchAll({
            type: "window",
            includeUncontrolled: true
        }).then((windowClients) => {
            for (const client of windowClients) {
                if ("focus" in client) {
                    client.navigate(targetUrl);
                    return client.focus();
                }
            }

            return clients.openWindow(targetUrl);
        })
    );
});
