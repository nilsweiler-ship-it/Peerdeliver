/**
 * Open the chat for one delivery from anywhere in the app.
 *
 * The chat lives in its own tab. Before this, the only way in was that tab's
 * list, and the chat buttons on the delivery screens did nothing at all.
 * `initial: false` keeps the list underneath, so Back lands on the list.
 */
export function openChat(navigation: any, deliveryId: string, otherName?: string) {
  navigation.navigate('ChatStack', {
    screen: 'Chat',
    params: { deliveryId, otherName },
    initial: false,
  });
}

/** Statuses in which both sides are known to each other and may write. */
export const CHAT_STATUSES = ['matched', 'accepted', 'in_transit', 'disputed', 'delivered'] as const;
