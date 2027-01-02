import * as React from 'react'
import { Body, Button, Container, Head, Heading, Html, Preview, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

export interface BusinessApprovalEmailProps {
  decision?: 'approved' | 'rejected'
  reason?: string
}

export const BusinessApprovalEmail = ({ decision = 'approved', reason = '' }: BusinessApprovalEmailProps) => {
  const approved = decision === 'approved'
  const showReason = !approved && reason.trim().length > 0

  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>{approved ? 'Your Kolahai business account is approved' : 'Update on your Kolahai business registration'}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Text style={brand}>Kolahai Blu</Text>
          <Heading style={h1}>{approved ? 'Your business account is approved' : 'Update on your business registration'}</Heading>
          <Text style={text}>
            {approved
              ? 'Your Kolahai business account has been approved. You can now sign in and order water at business prices.'
              : 'Your Kolahai business registration was not approved.'}
          </Text>
          {showReason ? <Text style={reasonBox}><strong>Reason:</strong> {reason}</Text> : null}
          <Button style={button} href="https://kolahai.com/business-account">
            {approved ? 'Order water' : 'View registration status'}
          </Button>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: BusinessApprovalEmail,
  subject: (data: Record<string, any>) => data['decision'] === 'rejected'
    ? 'Update on your Kolahai business registration'
    : 'Your Kolahai business account is approved',
  displayName: 'Business approval or rejection',
  previewData: { decision: 'approved', reason: '' },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif' }
const container = { padding: '32px 25px', maxWidth: '520px', borderTop: '6px solid #087ECA' }
const brand = { color: '#087ECA', fontSize: '18px', fontWeight: 'bold', margin: '0 0 20px' }
const h1 = { fontSize: '22px', fontWeight: 'bold' as const, color: '#083A5C', margin: '0 0 20px' }
const text = { fontSize: '14px', color: '#55575d', lineHeight: '1.5', margin: '0 0 25px' }
const reasonBox = { backgroundColor: '#DFF6FF', color: '#083A5C', fontSize: '14px', lineHeight: '1.5', padding: '14px 16px', borderRadius: '8px', margin: '0 0 25px' }
const button = { backgroundColor: '#087ECA', color: '#ffffff', fontSize: '14px', border: '1px solid #087ECA', borderRadius: '8px', padding: '12px 20px', textDecoration: 'none' }
