import * as React from 'react'

import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Text,
} from '@react-email/components'

interface MagicLinkEmailProps {
  siteName: string
  confirmationUrl: string
  token?: string
}

export const MagicLinkEmail = ({
  siteName,
  confirmationUrl,
  token,
}: MagicLinkEmailProps) => (
  <Html lang="en" dir="ltr">
    <Head>
      <style>{darkModeCss}</style>
    </Head>
    <Preview>Your sign-in code or secure link for {siteName}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={{ color: '#087ECA', fontSize: '18px', fontWeight: 'bold', margin: '0 0 20px' }}>Kolahai Blu</Text>
        <Heading style={h1}>Sign in to {siteName}</Heading>
        <Text style={text}>
          Click the button below to log in to {siteName}. This link will expire
          shortly.
        </Text>
        {token ? <>
          <Text style={text}>Enter this one-time code in the Kolahai checkout window. Never share it with anyone.</Text>
          <Text style={{ backgroundColor: '#DFF6FF', color: '#083A5C', fontFamily: 'Courier, monospace', fontSize: '28px', fontWeight: 'bold', letterSpacing: '6px', padding: '18px', textAlign: 'center' }}>{token}</Text>
          <Text style={text}>This code expires shortly. You can also use the secure button below.</Text>
        </> : null}
        <Button className="dm-btn" style={button} href={confirmationUrl}>
          Log In
        </Button>
        <Text style={footer}>
          If you didn't request this link, you can safely ignore this email.
        </Text>
      </Container>
    </Body>
  </Html>
)

export default MagicLinkEmail

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif' }
const container = { padding: '32px 25px', maxWidth: '520px', borderTop: '6px solid #087ECA' }
const h1 = {
  fontSize: '22px',
  fontWeight: 'bold' as const,
  color: '#083A5C',
  margin: '0 0 20px',
}
const text = {
  fontSize: '14px',
  color: '#55575d',
  lineHeight: '1.5',
  margin: '0 0 25px',
}
const button = {
  backgroundColor: '#087ECA',
  color: '#ffffff',
  fontSize: '14px',
  border: '1px solid #087ECA',
  borderRadius: '8px',
  padding: '12px 20px',
  textDecoration: 'none',
}
const footer = { fontSize: '12px', color: '#999999', margin: '30px 0 0' }
// Rendered as a text child, which React may HTML-escape: keep this CSS free of >, &, and quotes.
const darkModeCss = `
  @media (prefers-color-scheme: dark) {
    .dm-btn { background-color: #ffffff !important; color: #000000 !important; }
  }
  [data-ogsc] .dm-btn { background-color: #ffffff !important; color: #000000 !important; }
  [data-ogsb] .dm-btn { background-color: #ffffff !important; color: #000000 !important; }
`
