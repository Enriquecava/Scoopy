require "test_helper"

class ProductIdentificationsControllerTest < ActionDispatch::IntegrationTest
  setup do
    @user = User.create!(email: "product.identification.#{SecureRandom.uuid}@example.com", password: "123456")
    @auth_headers = { "Authorization" => "Bearer #{sign_in(@user)}" }
    @provider = Provider.find_or_initialize_by(id: 1)
    @provider.update!(name: "Amazon", url: "https://www.amazon.es/")
  end

  def sign_in(user)
    post user_session_url, params: { user: { email: user.email, password: "123456" } }, as: :json
    response.parsed_body.fetch("token")
  end

  test "should enqueue identification and return an accepted request" do
    assert_enqueued_with(job: ProductIdentificationJob) do
      post product_identifications_url,
           params: { provider_id: @provider.id, url: "https://www.amazon.es/dp/ABC123" },
           headers: @auth_headers,
           as: :json
    end

    assert_response :accepted
    assert_equal "pending", response.parsed_body.fetch("status")
    assert_equal "https://www.amazon.es/dp/ABC123", ProductIdentification.last.url
  end

  test "should enqueue every valid item in a batch under one batch id" do
    items = [
      { provider_id: @provider.id, url: "https://www.amazon.es/dp/ABC123" },
      { provider_id: @provider.id, url: "https://www.amazon.es/dp/DEF456" }
    ]

    assert_enqueued_jobs 2, only: ProductIdentificationJob do
      post product_identifications_url,
           params: { items: items },
           headers: @auth_headers,
           as: :json
    end

    assert_response :accepted
    batch = response.parsed_body
    assert_equal 2, batch.fetch("items").length
    assert_equal [ "pending", "pending" ], batch.fetch("items").map { |item| item.fetch("status") }
    assert_equal [ 0, 1 ], batch.fetch("items").map { |item| item.fetch("index") }
    assert_equal 1, ProductIdentification.select(:batch_id).distinct.count
    assert_equal 2, ProductIdentification.where(batch_id: batch.fetch("batch_id")).count
  end

  test "should report an invalid item without blocking valid items in the batch" do
    items = [
      { provider_id: @provider.id, url: "https://www.amazon.es/dp/ABC123" },
      { provider_id: @provider.id, url: "https://example.com/product/DEF456" }
    ]

    assert_enqueued_jobs 1, only: ProductIdentificationJob do
      post product_identifications_url,
           params: { items: items },
           headers: @auth_headers,
           as: :json
    end

    assert_response :accepted
    results = response.parsed_body.fetch("items")
    assert_equal "pending", results[0].fetch("status")
    assert_equal "failed", results[1].fetch("status")
    assert_equal "provider_url_mismatch", results[1].fetch("error")
    assert_equal @provider.url, results[1].fetch("provider_url")
  end

  test "should reject batches with more than seven items" do
    items = Array.new(8) do |index|
      { provider_id: @provider.id, url: "https://www.amazon.es/dp/ITEM#{index}" }
    end

    post product_identifications_url,
         params: { items: items },
         headers: @auth_headers,
         as: :json

    assert_response :unprocessable_entity
    assert_equal "batch_limit_exceeded", response.parsed_body.fetch("error")
    assert_empty ProductIdentification.all
  end

  test "should count a batch as one request for rate limiting" do
    post product_identifications_url,
         params: {
           items: [
             { provider_id: @provider.id, url: "https://www.amazon.es/dp/ABC123" },
             { provider_id: @provider.id, url: "https://www.amazon.es/dp/DEF456" }
           ]
         },
         headers: @auth_headers,
         as: :json
    assert_response :accepted
    ProductIdentification.update_all(status: :completed, finished_at: Time.current)

    4.times do |index|
      ProductIdentification.create!(
        user: @user,
        provider: @provider,
        url: "https://www.amazon.es/dp/OLDER#{index}",
        status: :completed,
        finished_at: Time.current
      )
    end

    post product_identifications_url,
         params: { items: [ { provider_id: @provider.id, url: "https://www.amazon.es/dp/GHI789" } ] },
         headers: @auth_headers,
         as: :json

    assert_response :too_many_requests
    assert_equal "rate_limited", response.parsed_body.fetch("error")
  end

  test "should accept the configured provider host without its www prefix" do
    post product_identifications_url,
         params: { provider_id: @provider.id, url: "https://amazon.es/dp/ABC123" },
         headers: @auth_headers,
         as: :json

    assert_response :accepted
  end

  test "should rate limit a second active identification" do
    post product_identifications_url,
         params: { provider_id: @provider.id, url: "https://www.amazon.es/dp/ABC123" },
         headers: @auth_headers,
         as: :json
    assert_response :accepted

    post product_identifications_url,
         params: { provider_id: @provider.id, url: "https://www.amazon.es/dp/DEF456" },
         headers: @auth_headers,
         as: :json

    assert_response :too_many_requests
    assert_equal "rate_limited", response.parsed_body.fetch("error")
  end

  test "should return service unavailable when the job cannot be queued" do
    original_perform_later = ProductIdentificationJob.method(:perform_later)
    ProductIdentificationJob.singleton_class.define_method(:perform_later) do |_identification_id|
      raise ActiveJob::EnqueueError, "queue unavailable"
    end

    begin
      post product_identifications_url,
           params: { provider_id: @provider.id, url: "https://www.amazon.es/dp/ABC123" },
           headers: @auth_headers,
           as: :json
    ensure
      ProductIdentificationJob.singleton_class.define_method(:perform_later, original_perform_later)
    end

    assert_response :service_unavailable
    assert_equal "identification_unavailable", response.parsed_body.fetch("error")
    assert ProductIdentification.last.failed?
    assert_nil ProductIdentification.last.url
  end

  test "should reject a URL from a different provider host" do
    post product_identifications_url,
         params: { provider_id: @provider.id, url: "https://example.com/product/ABC123" },
         headers: @auth_headers,
         as: :json

    assert_response :bad_request
    assert_equal "provider_url_mismatch", response.parsed_body.fetch("error")
    assert_equal @provider.url, response.parsed_body.fetch("provider_url")
    assert_empty ProductIdentification.all
  end

  test "should reject malformed, non-HTTPS URLs and URLs with credentials" do
    [
      "",
      "not-a-url",
      "http://www.amazon.es/dp/ABC123",
      "https://user:password@www.amazon.es/dp/ABC123"
    ].each do |url|
      post product_identifications_url,
           params: { provider_id: @provider.id, url: url },
           headers: @auth_headers,
           as: :json

      assert_response :bad_request
      assert_equal "invalid_url", response.parsed_body.fetch("error")
    end
  end

  test "should reject URLs with a nonstandard port or excessive length" do
    [
      "https://www.amazon.es:8443/dp/ABC123",
      "https://www.amazon.es/#{'a' * 2_049}"
    ].each do |url|
      post product_identifications_url,
           params: { provider_id: @provider.id, url: url },
           headers: @auth_headers,
           as: :json

      assert_response :bad_request
      assert_equal "invalid_url", response.parsed_body.fetch("error")
    end
  end

  test "should reject providers not supported by the scraper" do
    unsupported_provider = Provider.create!(id: 6, name: "Unsupported", url: "https://unsupported.example")

    post product_identifications_url,
         params: { provider_id: unsupported_provider.id, url: "https://unsupported.example/product" },
         headers: @auth_headers,
         as: :json

    assert_response :bad_request
    assert_equal "invalid_provider", response.parsed_body.fetch("error")
  end

  test "should return identification status to its owner" do
    identification = ProductIdentification.create!(
      user: @user,
      provider: @provider,
      url: "https://www.amazon.es/dp/ABC123",
      status: :completed,
      identifiers: [
        { "variante" => "80ML", "sku" => "1699307" },
        { "variante" => "50ML", "sku" => "1699308" }
      ],
      finished_at: Time.current
    )

    get product_identification_url(identification), headers: @auth_headers, as: :json

    assert_response :success
    assert_equal "completed", response.parsed_body.fetch("status")
    assert_equal(
      [
        { "variante" => "80ML", "sku" => "1699307" },
        { "variante" => "50ML", "sku" => "1699308" }
      ],
      response.parsed_body.fetch("identifiers")
    )
    assert_nil response.parsed_body["error"]
  end

  test "should not expose another user's identification" do
    other_user = User.create!(email: "other.identification.#{SecureRandom.uuid}@example.com", password: "123456")
    identification = ProductIdentification.create!(
      user: other_user,
      provider: @provider,
      url: "https://www.amazon.es/dp/ABC123"
    )

    get product_identification_url(identification), headers: @auth_headers, as: :json

    assert_response :not_found
  end

  test "should require authentication" do
    post product_identifications_url,
         params: { provider_id: @provider.id, url: "https://www.amazon.es/dp/ABC123" },
         as: :json

    assert_response :unauthorized
  end
end
