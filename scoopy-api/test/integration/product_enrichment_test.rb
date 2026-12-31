require "test_helper"

class ProductEnrichmentTest < ActionDispatch::IntegrationTest
  setup do
    @product = products(:one)
    @provider = providers(:one)
    @listing = providers_products(:one)
    @admin = User.create!(email: "enrichment-admin-#{SecureRandom.uuid}@example.com", password: "123456", role: :admin)
    @user = User.create!(email: "enrichment-user-#{SecureRandom.uuid}@example.com", password: "123456")
    @admin_headers = authorization(@admin)
    @user_headers = authorization(@user)
  end

  test "catalogs are readable by users and writable only by admins" do
    post "/brands", params: { name: "Dodot" }, headers: @user_headers, as: :json
    assert_response :forbidden
    post "/brands", params: { name: "  Dodot  " }, headers: @admin_headers, as: :json
    assert_response :created
    brand_id = response.parsed_body.fetch("id")
    post "/brands", params: { name: "dodot" }, headers: @admin_headers, as: :json
    assert_response :conflict
    patch "/products/#{@product.id}", params: { product: { brand_id: brand_id } }, headers: @admin_headers, as: :json
    assert_response :success
    delete "/brands/#{brand_id}", headers: @admin_headers, as: :json
    assert_response :conflict
    get "/brands", headers: @user_headers, as: :json
    assert_equal "Dodot", response.parsed_body.first.fetch("name")
  end

  test "unit measure normalization is stored, returned and validated" do
    post "/unit_measures", params: {
      name: "g",
      normalization_dimension: "mass",
      normalization_factor: "0.001",
      normalized_unit: "kg"
    }, headers: @admin_headers, as: :json
    assert_response :created
    measure_id = response.parsed_body.fetch("id")
    assert_equal "mass", response.parsed_body.fetch("normalization_dimension")
    assert_equal "0.001", response.parsed_body.fetch("normalization_factor")
    assert_equal "kg", response.parsed_body.fetch("normalized_unit")

    get "/unit_measures", headers: @user_headers, as: :json
    assert_response :success
    normalized_measure = response.parsed_body.find { |measure| measure.fetch("id") == measure_id }
    assert_equal "kg", normalized_measure.fetch("normalized_unit")

    patch "/unit_measures/#{measure_id}", params: { normalization_factor: "0.001" }, headers: @admin_headers, as: :json
    assert_response :success
    assert_equal "g", response.parsed_body.fetch("name")
    assert_equal "mass", response.parsed_body.fetch("normalization_dimension")

    post "/unit_measures", params: {
      name: "invalid measure",
      normalization_dimension: "mass",
      normalization_factor: "0"
    }, headers: @admin_headers, as: :json
    assert_response :unprocessable_content

    post "/unit_measures", params: {
      name: "negative measure",
      normalization_dimension: "mass",
      normalization_factor: "-0.001",
      normalized_unit: "kg"
    }, headers: @admin_headers, as: :json
    assert_response :unprocessable_content
  end

  test "multiple presentations of the same provider keep prices separate" do
    measure = UnitMeasure.create!(name: "pañales")
    post "/products/#{@product.id}/presentations", params: { presentation: { value: 120, unit_measure_id: measure.id } }, headers: @admin_headers, as: :json
    assert_response :created
    presentation_id = response.parsed_body.fetch("id")
    post "/products/#{@product.id}/presentations", params: { presentation: { value: 120, unit_measure_id: measure.id } }, headers: @admin_headers, as: :json
    assert_response :conflict
    assert_equal "duplicate_presentation", response.parsed_body.fetch("error")
    post "/products/#{@product.id}/provider_listings", params: { listing: { provider_id: @provider.id, ssn: "second-ssn", product_presentation_id: presentation_id } }, headers: @admin_headers, as: :json
    assert_response :created
    second = ProvidersProduct.find(response.parsed_body.fetch("id"))
    PriceHistory.create!(product: @product, provider: @provider, providers_product: second, price: 19, currency: "EUR")
    get "/products/#{@product.id}/price_history", headers: @user_headers, as: :json
    assert_response :success
    histories = response.parsed_body.fetch("price_history")
    assert_equal [ @listing.product_presentation_id, presentation_id ].sort, histories.map { |history| history.fetch("product_presentation_id") }.uniq.sort
    delete "/products/#{@product.id}/presentations/#{presentation_id}", headers: @admin_headers, as: :json
    assert_response :conflict
    post "/products/#{@product.id}/provider_listings", params: { listing: { provider_id: @provider.id, ssn: @listing.ssn, product_presentation_id: presentation_id } }, headers: @admin_headers, as: :json
    assert_response :conflict
  end

  test "price history can be limited to a supported period" do
    prices = {
      recent: 14.days.ago,
      month: 25.days.ago,
      quarter: 2.months.ago,
      year: 6.months.ago,
      older: 2.years.ago
    }.to_h do |name, created_at|
      [ name, PriceHistory.create!(
        product: @product,
        provider: @provider,
        providers_product: @listing,
        price: 10,
        currency: "EUR",
        created_at: created_at
      ).id ]
    end
    old_listing = @product.providers_products.create!(
      provider: @provider,
      ssn: "old-history-listing",
      product_presentation: @listing.product_presentation
    )
    old_listing_price = PriceHistory.create!(
      product: @product,
      provider: @provider,
      providers_product: old_listing,
      price: 77,
      currency: "EUR",
      created_at: 20.days.ago
    )

    {
      nil => [ :recent, :month ],
      "15_days" => [ :recent, :month ],
      "1_month" => [ :month, :quarter ],
      "3_months" => [ :quarter, :year ],
      "1_year" => [ :year, :older ],
      "all" => [ :older, nil ]
    }.each do |period, (included, excluded)|
      params = period ? { period: period } : {}
      get "/products/#{@product.id}/price_history", params: params, headers: @user_headers
      assert_response :success
      history_ids = response.parsed_body.fetch("price_history").pluck("id")
      assert_includes history_ids, prices.fetch(included)
      assert_not_includes history_ids, prices.fetch(excluded) if excluded
      if period == "15_days"
        refute_includes history_ids, old_listing_price.id
        latest_price = response.parsed_body.fetch("latest_prices").find do |entry|
          entry.fetch("providers_product_id") == old_listing.id
        end
        assert_equal old_listing_price.id, latest_price.fetch("id")
      end
    end
  end

  test "price history rejects unsupported periods" do
    get "/products/#{@product.id}/price_history", params: { period: "forever" }, headers: @user_headers

    assert_response :bad_request, response.body
    assert_equal "invalid period", response.parsed_body.fetch("error")
  end

  test "reassigning a listing preserves its historical prices and incidents" do
    measure = UnitMeasure.create!(name: "ml")
    presentation = @product.product_presentations.create!(unit: Unit.create!(value: 500), unit_measure: measure)
    original_id = @listing.product_presentation_id
    incident = ScraperIncident.create!(product: @product, provider: @provider, providers_product: @listing)
    patch "/products/#{@product.id}/provider_listings/#{@listing.id}", params: { listing: { product_presentation_id: presentation.id } }, headers: @admin_headers, as: :json
    assert_response :success
    assert_equal presentation.id, @listing.reload.product_presentation_id
    assert_equal original_id, price_histories(:one).reload.product_presentation_id
    assert_equal original_id, incident.reload.product_presentation_id
    assert incident.open?
  end

  test "editing a presentation creates another and moves only selected listings" do
    measure = UnitMeasure.create!(name: "packs")
    original = @product.product_presentations.create!(unit: Unit.create!(value: 60), unit_measure: measure)
    first = @product.providers_products.create!(provider: @provider, ssn: "packs-first", product_presentation: original)
    second = @product.providers_products.create!(provider: @provider, ssn: "packs-second", product_presentation: original)
    price = PriceHistory.create!(product: @product, provider: @provider, providers_product: first, price: 10, currency: "EUR")
    incident = ScraperIncident.create!(product: @product, provider: @provider, providers_product: first)

    patch "/products/#{@product.id}/presentations/#{original.id}", params: { presentation: { value: 120, unit_measure_id: measure.id } }, headers: @admin_headers, as: :json
    assert_response :created
    new_id = response.parsed_body.fetch("id")
    assert_not_equal original.id, new_id
    assert_equal 60, original.reload.unit.value

    patch "/products/#{@product.id}/provider_listings/#{first.id}", params: { listing: { product_presentation_id: new_id } }, headers: @admin_headers, as: :json
    assert_response :success
    assert_equal new_id, first.reload.product_presentation_id
    assert_equal original.id, second.reload.product_presentation_id
    assert_equal original.id, price.reload.product_presentation_id
    assert_equal original.id, incident.reload.product_presentation_id
    assert incident.open?
    new_price = PriceHistory.create!(product: @product, provider: @provider, providers_product: first, price: 20, currency: "EUR")
    assert_equal new_id, new_price.product_presentation_id
    delete "/products/#{@product.id}/presentations/#{original.id}", headers: @admin_headers, as: :json
    assert_response :conflict
  end

  test "SSN-only and unchanged presentation updates do not rewrite history" do
    ScraperIncident.create!(product: @product, provider: @provider, providers_product: @listing)
    queries = []
    subscriber = ->(_name, _start, _finish, _id, payload) { queries << payload[:sql] }
    ActiveSupport::Notifications.subscribed(subscriber, "sql.active_record") do
      [
        { ssn: "updated-ssn" },
        { product_presentation_id: @listing.product_presentation_id }
      ].each do |attrs|
        patch "/products/#{@product.id}/provider_listings/#{@listing.id}", params: { listing: attrs }, headers: @admin_headers, as: :json
        assert_response :success
      end
    end
    assert_empty queries.grep(/\AUPDATE "(price_histories|scraper_incidents)"/i)
  end

  test "product detail loads nested associations without per-presentation queries" do
    measure = UnitMeasure.create!(
      name: "query test measure",
      normalization_dimension: "mass",
      normalization_factor: 0.001,
      normalized_unit: "kg"
    )
    3.times do |index|
      presentation = @product.product_presentations.create!(unit: Unit.create!(value: 101 + index), unit_measure: measure)
      @product.providers_products.create!(provider: @provider, ssn: "query-test-#{index}", product_presentation: presentation)
    end

    queries = []
    subscriber = ->(_name, _start, _finish, _id, payload) { queries << payload[:sql] unless payload[:cached] }
    ActiveSupport::Notifications.subscribed(subscriber, "sql.active_record") do
      get "/products/#{@product.id}", headers: @user_headers, as: :json
    end
    assert_response :success
    payload = response.parsed_body
    assert_equal 4, payload.fetch("presentations").length
    assert_equal 4, payload.fetch("providers_products").length
    assert payload.fetch("presentations").all? { |presentation| presentation.fetch("providers_products").one? }
    normalized_measure = payload.fetch("presentations").find { |presentation| presentation["unit_measure"] }.fetch("unit_measure")
    assert_equal "mass", normalized_measure.fetch("normalization_dimension")
    assert_equal "kg", normalized_measure.fetch("normalized_unit")
    %w[providers_products providers product_presentations units unit_measures].each do |table|
      selects = queries.grep(/\ASELECT .* FROM "#{table}"/i)
      assert_equal 1, selects.size, "expected one query for #{table}, got #{selects.inspect}"
    end
  end

  test "recreates the unknown presentation after it is edited or deleted" do
    product = Product.create!(name: "New product")
    default = product.default_presentation
    measure = UnitMeasure.create!(name: "litres")
    patch "/products/#{product.id}/presentations/#{default.id}", params: { presentation: { value: 1, unit_measure_id: measure.id } }, headers: @admin_headers, as: :json
    assert_response :success

    post "/products/#{product.id}/provider_listings", params: { listing: { provider_id: @provider.id, ssn: "default-listing" } }, headers: @admin_headers, as: :json
    assert_response :created
    recreated = product.default_presentation
    assert_equal default.id, recreated.id
    assert_equal recreated.id, response.parsed_body.fetch("product_presentation_id")

    product_without_listing = Product.create!(name: "Orphan product")
    deleted = product_without_listing.default_presentation
    delete "/products/#{product_without_listing.id}/presentations/#{deleted.id}", headers: @admin_headers, as: :json
    assert_response :no_content
    price = PriceHistory.create!(product: product_without_listing, provider: @provider, price: 9, currency: "EUR")
    incident = ScraperIncident.create!(product: product_without_listing, provider: @provider)
    assert_not_equal deleted.id, price.product_presentation_id
    assert_equal price.product_presentation_id, incident.product_presentation_id
  end

  test "rejects a nonexistent presentation instead of silently using the default" do
    assert_no_difference "ProvidersProduct.count" do
      post "/products/#{@product.id}/provider_listings", params: { listing: { provider_id: @provider.id, ssn: "invalid-presentation", product_presentation_id: 9_999_999 } }, headers: @admin_headers, as: :json
      assert_response :unprocessable_content
    end
  end

  test "orphan prices and incidents can be manually associated with the right provider" do
    orphan_provider = providers(:two)
    price = PriceHistory.create!(product: @product, provider: orphan_provider, price: 9, currency: "EUR")
    incident = ScraperIncident.create!(product: @product, provider: orphan_provider, status: :resolved)
    assert_nil price.providers_product_id
    listing = @product.providers_products.create!(provider: orphan_provider, ssn: "legacy-ssn")
    post "/products/#{@product.id}/provider_listings/#{listing.id}/legacy/prices/#{price.id}", headers: @admin_headers, as: :json
    assert_response :no_content
    post "/products/#{@product.id}/provider_listings/#{listing.id}/legacy/incidents/#{incident.id}", headers: @admin_headers, as: :json
    assert_response :no_content
    assert_equal listing.id, price.reload.providers_product_id
    assert_equal listing.id, incident.reload.providers_product_id
  end

  test "users cannot manage presentations or listings" do
    post "/products/#{@product.id}/presentations", params: { presentation: { value: 1 } }, headers: @user_headers, as: :json
    assert_response :forbidden
    patch "/products/#{@product.id}", params: { product: { brand_id: 1 } }, headers: @user_headers, as: :json
    assert_response :forbidden
    patch "/products/#{@product.id}/provider_listings/#{@listing.id}", params: { listing: { ssn: "changed" } }, headers: @user_headers, as: :json
    assert_response :forbidden
  end

  test "rejects invalid quantities, measures and product catalogs" do
    measure = UnitMeasure.create!(name: "grams")
    [ { value: 0, unit_measure_id: measure.id },
      { value: 1, unit_measure_id: nil },
      { value: 1, unit_measure_id: 9_999_999 } ].each do |attrs|
      post "/products/#{@product.id}/presentations", params: { presentation: attrs }, headers: @admin_headers, as: :json
      assert_response :unprocessable_content
    end
    patch "/products/#{@product.id}", params: { product: { brand_id: 9_999_999 } }, headers: @admin_headers, as: :json
    assert_response :unprocessable_content
  end

  private

  def authorization(user)
    post user_session_url, params: { user: { email: user.email, password: "123456" } }, as: :json
    { "Authorization" => "Bearer #{response.parsed_body.fetch('token')}" }
  end
end
