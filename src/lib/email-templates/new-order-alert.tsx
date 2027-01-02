import * as React from 'react'
import { Body, Button, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

export interface NewOrderAlertEmailProps {
  orderNumber?: string
  quantity?: number
  total?: string
  deliveryDate?: string
  dashboardUrl?: string
}

export const NewOrderAlertEmail = ({
  orderNumber = 'Not available',
  quantity,
  total = 'Not available',
  deliveryDate = 'Not scheduled',
  dashboardUrl = 'https://kolahai.com/owner',
}: NewOrderAlertEmailProps) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>New Kolahai order {orderNumber}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={brand}>Kolahai Blu</Text>
        <Heading style={h1}>New order booked</Heading>
        <Text style={text}>A new order has been booked.</Text>
        <Section style={details}>
          <Text style={detail}><strong>Order:</strong> {orderNumber}</Text>
          <Text style={detail}><strong>Jars:</strong> {quantity ?? 'Not available'}</Text>
          <Text style={detail}><strong>Order total:</strong> {total}</Text>
          <Text style={detail}><strong>Delivery date:</strong> {deliveryDate}</Text>
        </Section>
        <Text style={note}>This is a booking alert, not a payment confirmation.</Text>
        <Button style={button} href={dashboardUrl}>Open admin dashboard</Button>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: NewOrderAlertEmail,
  subject: (data: Record<string, any>) => `New Kolahai order — ${data['orderNumber'] ?? 'booked'}`,
  displayName: 'New order alert',
  previewData: { orderNumber: 'KB-000001', quantity: 3, total: '₹297', deliveryDate: '3 Jan 2027', dashboardUrl: 'https://kolahai.com/owner' },
  to: 'mirsaqib_ali@yahoo.com',
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif' }
const container = { padding: '32px 25px', maxWidth: '520px', borderTop: '6px solid #087ECA' }
const brand = { color: '#087ECA', fontSize: '18px', fontWeight: 'bold', margin: '0 0 20px' }
const h1 = { fontSize: '22px', fontWeight: 'bold' as const, color: '#083A5C', margin: '0 0 20px' }
const text = { fontSize: '14px', color: '#55575d', lineHeight: '1.5', margin: '0 0 20px' }
const details = { backgroundColor: '#DFF6FF', borderRadius: '12px', padding: '16px 20px', margin: '0 0 20px' }
const detail = { color: '#083A5C', fontSize: '14px', lineHeight: '1.7', margin: '0' }
const note = { color: '#55575d', fontSize: '12px', lineHeight: '1.5', margin: '0 0 25px' }
const button = { backgroundColor: '#087ECA', color: '#ffffff', fontSize: '14px', border: '1px solid #087ECA', borderRadius: '8px', padding: '12px 20px', textDecoration: 'none' }
