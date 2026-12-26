import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, spacing, typography } from '../../theme';
import { useTranslation } from 'react-i18next';
import type { Message } from '@peerdeliver/shared';
import { parseSystemMessage } from '@peerdeliver/shared';

interface MessageBubbleProps {
  message: Message;
  isOwn: boolean;
}

export function MessageBubble({ message, isOwn }: MessageBubbleProps) {
  const { t } = useTranslation();
  const time = new Date(message.createdAt).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });

  // Shlep's own notices (driver confirmed, parcel picked up, ...) are nobody's
  // message: shown centred, in the reader's language.
  const sys = parseSystemMessage(message.content);
  if (sys) {
    return (
      <View style={styles.sysContainer}>
        <Text style={styles.sysText}>{t(`chat.sys.${sys.key}`, { name: sys.name ?? '', minutes: sys.minutes ?? '' })}</Text>
        <Text style={styles.time}>{time}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, isOwn ? styles.ownContainer : styles.otherContainer]}>
      <View style={[styles.bubble, isOwn ? styles.ownBubble : styles.otherBubble]}>
        <Text style={[styles.text, isOwn ? styles.ownText : styles.otherText]}>
          {message.content}
        </Text>
      </View>
      <View style={[styles.metaRow, isOwn ? styles.ownMetaRow : styles.otherMetaRow]}>
        <Text style={styles.time}>{time}</Text>
        {isOwn && <Text style={styles.receipt}>{message.readAt ? t('chat.read') : t('chat.sent')}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sysContainer: {
    alignSelf: 'center',
    alignItems: 'center',
    maxWidth: '86%',
    marginVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    gap: 2,
  },
  sysText: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  container: {
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
    maxWidth: '82%',
  },
  ownContainer: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
  },
  otherContainer: {
    alignSelf: 'flex-start',
    alignItems: 'flex-start',
  },
  bubble: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  ownBubble: {
    backgroundColor: colors.primary,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderBottomRightRadius: 5,
    borderBottomLeftRadius: 16,
  },
  otherBubble: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderBottomRightRadius: 16,
    borderBottomLeftRadius: 5,
  },
  text: {
    ...typography.body,
  },
  ownText: {
    color: colors.textInverse,
  },
  otherText: {
    color: colors.text,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: 3,
    paddingHorizontal: spacing.xs,
  },
  ownMetaRow: {
    justifyContent: 'flex-end',
  },
  otherMetaRow: {
    justifyContent: 'flex-start',
  },
  time: {
    ...typography.overline,
    color: colors.textLight,
  },
  receipt: {
    ...typography.overline,
    color: colors.impact,
  },
});
