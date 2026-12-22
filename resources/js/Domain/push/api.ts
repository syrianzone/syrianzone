import { api, API_V1 } from '@/Lib/api';

/** Sets the topics of this browser's subscription. An empty list ends it. */
export async function putPushSubscription(
    subscription: PushSubscription,
    topics: string[],
    governorate: string | null,
): Promise<void> {
    const { endpoint, keys } = subscription.toJSON();
    await api.put(`${API_V1}/push-subscription`, { endpoint, keys, topics, governorate });
}
