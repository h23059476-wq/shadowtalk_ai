with open(r'C:\Users\Hacker\Music\shadowtalk_ai\src\pages\ChatbotPage.tsx', 'r') as f:
    lines = f.readlines()

new_lines = []
i = 0
while i < len(lines):
    line = lines[i]
    # Check if this is the useEffect block that references handleSendMessage
    if 'useEffect(() => {' in line and i + 1 < len(lines) and 'sendLatestRef.current = handleSendMessage;' in lines[i+1]:
        # Skip this useEffect block (3 lines)
        i += 1  # skip the useEffect line
        i += 1  # skip the body line
        if i < len(lines) and '});' in lines[i]:
            i += 1  # skip the closing line
        # Don't add the useEffect here - we'll add it after handleSendMessage
        # Just keep the comment line if it exists
        if 'Latest-handle ref' in line:
            new_lines.append(line)
        else:
            # Skip blank lines or other lines in this block
            pass
    elif 'const handleSendMessage = async' in line:
        new_lines.append(line)
        # Add the useEffect after this line
        new_lines.append('  // Latest-handle ref: the silent anonymous sign-in re-entering the send flow')
        new_lines.append('  // must call the CURRENT render\'s handler (the old closure has user=null).')
        new_lines.append('  useEffect(() => {')
        new_lines.append('    sendLatestRef.current = handleSendMessage;')
        new_lines.append('  }, []);')
        i += 1
    else:
        new_lines.append(line)
        i += 1

with open(r'C:\Users\Hacker\Music\shadowtalk_ai\src\pages\ChatbotPage.tsx', 'w') as f:
    f.writelines(new_lines)

print('Done')