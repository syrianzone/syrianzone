import { api, API_V1 } from '@/Lib/api';

/** Sets the topics of this browser's subscription. */
export async function putPushSubscription(
    subscription: PushSubscription,
    topics: string[],
    governorate: string | null,
): Promise<void> {
    const { endpoint, keys } = subscription.toJSON();
    await api.put(`${API_V1}/push-subscription`, { endpoint, keys, topics, governorate });
}

/** Deletes a subscription at the server. The address is enough, because the browser may have dropped it already. */
export async function endPushSubscription(endpoint: string): Promise<void> {
    await api.put(`${API_V1}/push-subscription`, { endpoint, topics: [] });
}
